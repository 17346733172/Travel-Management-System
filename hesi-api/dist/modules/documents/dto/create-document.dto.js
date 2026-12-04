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
Object.defineProperty(exports, "__esModule", { value: true });
exports.CreateDocumentDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
class CreateDocumentDto {
    templateType;
    category;
    title;
    amount;
    invoiceIds;
    ccUserIds;
    formData;
}
exports.CreateDocumentDto = CreateDocumentDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.TemplateType, description: '单据模板类型' }),
    (0, class_validator_1.IsEnum)(client_1.TemplateType),
    __metadata("design:type", String)
], CreateDocumentDto.prototype, "templateType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.ExpenseCategory, description: '费用分类（个人费用/部门费用）' }),
    (0, class_validator_1.IsEnum)(client_1.ExpenseCategory),
    __metadata("design:type", String)
], CreateDocumentDto.prototype, "category", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '深圳客户拜访差旅报销', description: '单据标题' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateDocumentDto.prototype, "title", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '1280.50', description: '单据金额（精确到两位小数字符串）' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确，最多保留两位小数' }),
    __metadata("design:type", String)
], CreateDocumentDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String], description: '关联发票 ID 列表' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], CreateDocumentDto.prototype, "invoiceIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String], description: '抄送人 ID 列表' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], CreateDocumentDto.prototype, "ccUserIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '表单扩展字段（事由、城市、起止时间、明细等）' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], CreateDocumentDto.prototype, "formData", void 0);
//# sourceMappingURL=create-document.dto.js.map