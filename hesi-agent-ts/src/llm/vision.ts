import { getConfig } from "../config.js";
import type { VisionExtractResult } from "../types/contracts.js";

const VISION_PROMPT = `你是企业系统报错与票据截图解析器。请严格识别图片中的系统界面与报错内容，只输出合法 JSON：
{
  "system": "费控 | 北森 | 12306 | 未知",
  "page_title": "页面或表单名称",
  "error_msg": "红色报错提示或异常文案原文",
  "readonly_fields": ["显示灰色不可编辑或无需填写的字段名"],
  "summary": "不超过60字的客观界面状态描述"
}`;

/** 前置 VLM 截图解析（1:1 对齐原 normalizer.py），避免将图片直接传入纯文本主模型。 */
export async function extractVisionAndNormalize(
  rawMessage: string,
  images: string[] | undefined,
  onStatus?: (step: string) => void,
): Promise<{ visionResult: VisionExtractResult; normalizedQuery: string }> {
  const rawMsg = (rawMessage ?? "").trim();
  const imgList = images ?? [];
  let visionResult: VisionExtractResult = {
    has_image: imgList.length > 0,
    system: "未知",
    page_title: "",
    error_msg: "",
    readonly_fields: [],
    summary: "",
    vision_available: true,
  };

  if (imgList.length > 0) {
    onStatus?.("正在识别上传的截图内容...");
    const cfg = getConfig();
    if (!cfg.vlmApiKey.trim()) {
      visionResult.vision_available = false;
      visionResult.summary = "当前未配置视觉模型 API Key，暂无法自动解析图片内容。";
    } else {
      try {
        const contentParts: Array<
          { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
        > = [{ type: "text", text: VISION_PROMPT }];
        for (const imgUrl of imgList.slice(0, 2)) {
          contentParts.push({ type: "image_url", image_url: { url: imgUrl } });
        }

        const resp = await fetch(`${cfg.vlmBaseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.vlmApiKey}`,
          },
          body: JSON.stringify({
            model: cfg.vlmModel,
            messages: [{ role: "user", content: contentParts }],
            temperature: 0.1,
            response_format: { type: "json_object" },
          }),
          signal: AbortSignal.timeout(25000),
        });

        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawJson = data.choices?.[0]?.message?.content ?? "{}";
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        visionResult = {
          has_image: true,
          system: String(parsed.system ?? "未知"),
          page_title: String(parsed.page_title ?? ""),
          error_msg: String(parsed.error_msg ?? ""),
          readonly_fields: Array.isArray(parsed.readonly_fields)
            ? parsed.readonly_fields.map(String)
            : [],
          summary: String(parsed.summary ?? ""),
          vision_available: true,
        };
      } catch (err) {
        visionResult.vision_available = false;
        visionResult.summary = `图片识别请求失败：${err instanceof Error ? err.message : String(err)}`;
      }
    }
  }

  const normalizedParts: string[] = [];
  if (rawMsg) normalizedParts.push(rawMsg);
  if (visionResult.has_image && visionResult.vision_available) {
    const extra = [
      visionResult.system !== "未知" ? visionResult.system : "",
      visionResult.page_title,
      visionResult.error_msg,
      visionResult.summary,
    ]
      .filter(Boolean)
      .join(" ");
    if (extra) normalizedParts.push(extra);
  }

  return {
    visionResult,
    normalizedQuery: normalizedParts.join(" | "),
  };
}
