"""LangGraph 有向图编排：归一化 -> 路由 -> 并行执行各子单元 -> 质检合成。"""

from langgraph.graph import END, START, StateGraph
from app.graph.nodes.enricher import enrich_prefill_node
from app.graph.nodes.form_and_finance_node import form_and_finance_node
from app.graph.nodes.normalizer import normalize_input_node
from app.graph.nodes.rag_node import rag_qa_node
from app.graph.nodes.router import router_node
from app.graph.nodes.synthesizer import synthesizer_node
from app.graph.nodes.trip_node import trip_plan_node
from app.graph.state import AgentState


def build_travel_agent_graph():
    builder = StateGraph(AgentState)

    builder.add_node("normalizer", normalize_input_node)
    builder.add_node("router", router_node)
    builder.add_node("rag_qa", rag_qa_node)
    builder.add_node("trip_plan", trip_plan_node)
    builder.add_node("form_finance", form_and_finance_node)
    builder.add_node("enrich_prefill", enrich_prefill_node)
    builder.add_node("synthesizer", synthesizer_node)

    builder.add_edge(START, "normalizer")
    builder.add_edge("normalizer", "router")

    # 路由后并行分发到 3 个执行单元（各单元内部按 route.intents 决定是否触发）
    builder.add_edge("router", "rag_qa")
    builder.add_edge("router", "trip_plan")
    builder.add_edge("router", "form_finance")

    # 多路汇聚后进行跨单元预算协同，再进入质检合成节点
    builder.add_edge("rag_qa", "enrich_prefill")
    builder.add_edge("trip_plan", "enrich_prefill")
    builder.add_edge("form_finance", "enrich_prefill")
    builder.add_edge("enrich_prefill", "synthesizer")
    builder.add_edge("synthesizer", END)

    return builder.compile()


travel_agent_graph = build_travel_agent_graph()
