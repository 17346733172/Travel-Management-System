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
exports.CreateQuickNoteDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
class CreateQuickNoteDto {
    expenseType;
    amount;
    occurredAt;
    remark;
}
exports.CreateQuickNoteDto = CreateQuickNoteDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '市内交通', description: '费用类型' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateQuickNoteDto.prototype, "expenseType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '48.00', description: '金额' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: '金额格式不正确' }),
    __metadata("design:type", String)
], CreateQuickNoteDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-04', description: '发生日期' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateQuickNoteDto.prototype, "occurredAt", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '去客户现场打车', description: '备注说明' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateQuickNoteDto.prototype, "remark", void 0);
//# sourceMappingURL=create-quick-note.dto.js.map