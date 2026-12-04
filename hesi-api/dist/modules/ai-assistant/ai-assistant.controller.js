"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiAssistantController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const ai_assistant_service_1 = require("./ai-assistant.service");
const ai_assistant_dto_1 = require("./dto/ai-assistant.dto");
let AiAssistantController = class AiAssistantController {
    aiService;
    constructor(aiService) {
        this.aiService = aiService;
    }
    async chat(user, dto, res) {
        await this.aiService.streamChat(user, dto, res);
    }
    async listConversations(user) {
        return this.aiService.listConversations(user.userId);
    }
    async getConversation(user, id) {
        return this.aiService.getConversation(user.userId, id);
    }
    async deleteConversation(user, id) {
        return this.aiService.deleteConversation(user.userId, id);
    }
    async listFaqs() {
        return this.aiService.listFaqs();
    }
    async createFaq(user, dto) {
        return this.aiService.createFaq(user, dto);
    }
};
exports.AiAssistantController = AiAssistantController;
__decorate([
    (0, common_1.Post)('chat'),
    (0, swagger_1.ApiOperation)({ summary: '与精智商旅 AI 助手对话（SSE 流式返回）' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, ai_assistant_dto_1.ChatRequestDto, Object]),
    __metadata("design:returntype", Promise)
], AiAssistantController.prototype, "chat", null);
__decorate([
    (0, common_1.Get)('conversations'),
    (0, swagger_1.ApiOperation)({ summary: '获取当前用户的 AI 对话历史列表' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AiAssistantController.prototype, "listConversations", null);
__decorate([
    (0, common_1.Get)('conversations/:id'),
    (0, swagger_1.ApiOperation)({ summary: '获取单条 AI 会话详情与消息记录' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AiAssistantController.prototype, "getConversation", null);
__decorate([
    (0, common_1.Delete)('conversations/:id'),
    (0, swagger_1.ApiOperation)({ summary: '删除 AI 会话' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AiAssistantController.prototype, "deleteConversation", null);
__decorate([
    (0, common_1.Get)('faqs'),
    (0, swagger_1.ApiOperation)({ summary: '获取 L2 权威纠错 FAQ 列表' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AiAssistantController.prototype, "listFaqs", null);
__decorate([
    (0, common_1.Post)('faqs'),
    (0, swagger_1.ApiOperation)({ summary: '管理员新增权威纠错 FAQ（立即覆盖文档库）' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, ai_assistant_dto_1.CreateFaqDto]),
    __metadata("design:returntype", Promise)
], AiAssistantController.prototype, "createFaq", null);
exports.AiAssistantController = AiAssistantController = __decorate([
    (0, swagger_1.ApiTags)('AI 商旅助手'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Controller)('ai-assistant'),
    __metadata("design:paramtypes", [ai_assistant_service_1.AiAssistantService])
], AiAssistantController);
//# sourceMappingURL=ai-assistant.controller.js.map