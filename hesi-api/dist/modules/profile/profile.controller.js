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
exports.ProfileController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const profile_dto_1 = require("./dto/profile.dto");
const profile_service_1 = require("./profile.service");
let ProfileController = class ProfileController {
    profileService;
    constructor(profileService) {
        this.profileService = profileService;
    }
    getOverview(user) {
        return this.profileService.getOverview(user.userId);
    }
    updateUser(user, dto) {
        return this.profileService.updateUser(user.userId, dto);
    }
    updateShortcuts(user, dto) {
        return this.profileService.updateShortcuts(user.userId, dto.shortcuts);
    }
    updateConfig(user, dto) {
        return this.profileService.updateConfig(user.userId, dto);
    }
    getContacts() {
        return this.profileService.getContacts();
    }
};
exports.ProfileController = ProfileController;
__decorate([
    (0, common_1.Get)('overview'),
    (0, swagger_1.ApiOperation)({ summary: '获取个人资料与钱包/易商卡/开票信息/常用配置' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ProfileController.prototype, "getOverview", null);
__decorate([
    (0, common_1.Patch)('user'),
    (0, swagger_1.ApiOperation)({ summary: '更新个人资料与银行卡信息' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, profile_dto_1.UpdateUserProfileDto]),
    __metadata("design:returntype", void 0)
], ProfileController.prototype, "updateUser", null);
__decorate([
    (0, common_1.Patch)('shortcuts'),
    (0, swagger_1.ApiOperation)({ summary: '更新首页我的常用排序与显隐' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, profile_dto_1.UpdateShortcutsDto]),
    __metadata("design:returntype", void 0)
], ProfileController.prototype, "updateShortcuts", null);
__decorate([
    (0, common_1.Patch)('config'),
    (0, swagger_1.ApiOperation)({ summary: '更新开票信息、易商卡、委托授权或还款记录' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, profile_dto_1.UpdateUserConfigDto]),
    __metadata("design:returntype", void 0)
], ProfileController.prototype, "updateConfig", null);
__decorate([
    (0, common_1.Get)('contacts'),
    (0, swagger_1.ApiOperation)({ summary: '获取企业通讯录' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], ProfileController.prototype, "getContacts", null);
exports.ProfileController = ProfileController = __decorate([
    (0, swagger_1.ApiTags)('个人中心与配置'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, common_1.Controller)('profile'),
    __metadata("design:paramtypes", [profile_service_1.ProfileService])
], ProfileController);
//# sourceMappingURL=profile.controller.js.map