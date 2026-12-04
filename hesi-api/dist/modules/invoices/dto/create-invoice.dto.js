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
exports.VerifyTaxNoDto = exports.CreateInvoiceDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
class CreateInvoiceDto {
    invoiceNo;
    invoiceCode;
    invoiceType;
    sellerName;
    sellerTaxNo;
    amount;
    invoiceDate;
}
exports.CreateInvoiceDto = CreateInvoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '26110099887766554499', description: '发票号码（全局唯一查重）' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "invoiceNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '011002400111', description: '发票代码' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "invoiceCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.InvoiceType, description: '发票类型' }),
    (0, class_validator_1.IsEnum)(client_1.InvoiceType),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "invoiceType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '北京京东世纪信息技术有限公司', description: '销方名称' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "sellerName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '91110108MA01234567', description: '销方税号' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "sellerTaxNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '238.50', description: '含税金额' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确' }),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-03', description: '开票日期' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateInvoiceDto.prototype, "invoiceDate", void 0);
class VerifyTaxNoDto {
    taxNo;
}
exports.VerifyTaxNoDto = VerifyTaxNoDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '91110108MA01TUXI88', description: '统一社会信用代码或纳税人识别号' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], VerifyTaxNoDto.prototype, "taxNo", void 0);
//# sourceMappingURL=create-invoice.dto.js.map