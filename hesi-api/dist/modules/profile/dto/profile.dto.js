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
exports.UpdateUserConfigDto = exports.UpdateUserProfileDto = exports.UpdateShortcutsDto = exports.ShortcutItemDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
class ShortcutItemDto {
    key;
    label;
    enabled;
}
exports.ShortcutItemDto = ShortcutItemDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ShortcutItemDto.prototype, "key", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ShortcutItemDto.prototype, "label", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ShortcutItemDto.prototype, "enabled", void 0);
class UpdateShortcutsDto {
    shortcuts;
}
exports.UpdateShortcutsDto = UpdateShortcutsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [ShortcutItemDto], description: '首页「我的常用」配置' }),
    (0, class_validator_1.IsArray)(),
    __metadata("design:type", Array)
], UpdateShortcutsDto.prototype, "shortcuts", void 0);
class UpdateUserProfileDto {
    name;
    phone;
    email;
    bankCardJson;
}
exports.UpdateUserProfileDto = UpdateUserProfileDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '刘金镛' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateUserProfileDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '13800138001' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateUserProfileDto.prototype, "phone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'liujinyong@tuxi.example.com' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateUserProfileDto.prototype, "email", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '收款银行卡信息' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], UpdateUserProfileDto.prototype, "bankCardJson", void 0);
class UpdateUserConfigDto {
    invoiceTitleJson;
    yishangCardJson;
    delegationJson;
    repaymentsJson;
}
exports.UpdateUserConfigDto = UpdateUserConfigDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '开票信息' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], UpdateUserConfigDto.prototype, "invoiceTitleJson", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '易商卡信息' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], UpdateUserConfigDto.prototype, "yishangCardJson", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '委托授权设置' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], UpdateUserConfigDto.prototype, "delegationJson", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: '还款记录列表' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    __metadata("design:type", Array)
], UpdateUserConfigDto.prototype, "repaymentsJson", void 0);
//# sourceMappingURL=profile.dto.js.map