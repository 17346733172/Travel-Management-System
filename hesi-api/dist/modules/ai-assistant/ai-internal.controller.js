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
exports.AiInternalController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const ai_assistant_service_1 = require("./ai-assistant.service");
const ai_assistant_dto_1 = require("./dto/ai-assistant.dto");
const internal_agent_guard_1 = require("./guards/internal-agent.guard");
let AiInternalController = class AiInternalController {
    aiService;
    constructor(aiService) {
        this.aiService = aiService;
    }
    async searchKnowledge(dto) {
        return this.aiService.searchKnowledge(dto.query, dto.systemTag);
    }
    async getTravelStandard(userId, city) {
        return this.aiService.queryTravelStandard(userId, city);
    }
    async getCorpHotels(city, maxPrice) {
        const parsedMax = maxPrice ? Number(maxPrice) : undefined;
        return this.aiService.queryCorpHotels(city || '', Number.isFinite(parsedMax) ? parsedMax : undefined);
    }
    async getFinanceSummary(userId) {
        return this.aiService.getUserFinanceSummary(userId);
    }
    async createFaq(dto) {
        return this.aiService.createFaqInternal(dto, 'agent-admin');
    }
};
exports.AiInternalController = AiInternalController;
__decorate([
    (0, common_1.Post)('knowledge/search'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_assistant_dto_1.InternalKnowledgeSearchDto]),
    __metadata("design:returntype", Promise)
], AiInternalController.prototype, "searchKnowledge", null);
__decorate([
    (0, common_1.Get)('travel-standard'),
    __param(0, (0, common_1.Query)('userId')),
    __param(1, (0, common_1.Query)('city')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AiInternalController.prototype, "getTravelStandard", null);
__decorate([
    (0, common_1.Get)('corp-hotels'),
    __param(0, (0, common_1.Query)('city')),
    __param(1, (0, common_1.Query)('maxPrice')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AiInternalController.prototype, "getCorpHotels", null);
__decorate([
    (0, common_1.Get)('finance-summary'),
    __param(0, (0, common_1.Query)('userId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AiInternalController.prototype, "getFinanceSummary", null);
__decorate([
    (0, common_1.Post)('faqs'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_assistant_dto_1.CreateFaqDto]),
    __metadata("design:returntype", Promise)
], AiInternalController.prototype, "createFaq", null);
exports.AiInternalController = AiInternalController = __decorate([
    (0, swagger_1.ApiExcludeController)(),
    (0, common_1.UseGuards)(internal_agent_guard_1.InternalAgentGuard),
    (0, common_1.Controller)('internal/ai'),
    __metadata("design:paramtypes", [ai_assistant_service_1.AiAssistantService])
], AiInternalController);
//# sourceMappingURL=ai-internal.controller.js.map