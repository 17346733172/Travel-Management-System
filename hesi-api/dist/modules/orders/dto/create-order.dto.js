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
exports.CreateTravelOrderDto = exports.CreateConsultationDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
class CreateConsultationDto {
    companyName;
    contactName;
    contactPhone;
    remark;
}
exports.CreateConsultationDto = CreateConsultationDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '土溪科技有限公司', description: '企业名称' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateConsultationDto.prototype, "companyName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '刘金镛', description: '联系人姓名' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateConsultationDto.prototype, "contactName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '13800138001', description: '联系电话' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateConsultationDto.prototype, "contactPhone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '50-200人，需要机票与酒店月结', description: '需求备注' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateConsultationDto.prototype, "remark", void 0);
class CreateTravelOrderDto {
    orderType;
    title;
    amount;
    detailJson;
}
exports.CreateTravelOrderDto = CreateTravelOrderDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.TravelOrderType, description: '订单类型' }),
    (0, class_validator_1.IsEnum)(client_1.TravelOrderType),
    __metadata("design:type", String)
], CreateTravelOrderDto.prototype, "orderType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'CA1501 北京首都 → 上海虹桥', description: '订单标题' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateTravelOrderDto.prototype, "title", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '980.00', description: '订单金额' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确' }),
    __metadata("design:type", String)
], CreateTravelOrderDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '行程扩展信息' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], CreateTravelOrderDto.prototype, "detailJson", void 0);
//# sourceMappingURL=create-order.dto.js.map