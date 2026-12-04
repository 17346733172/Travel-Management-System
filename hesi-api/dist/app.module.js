"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const prisma_module_1 = require("./prisma/prisma.module");
const approvals_module_1 = require("./modules/approvals/approvals.module");
const auth_module_1 = require("./modules/auth/auth.module");
const documents_module_1 = require("./modules/documents/documents.module");
const invoices_module_1 = require("./modules/invoices/invoices.module");
const orders_module_1 = require("./modules/orders/orders.module");
const profile_module_1 = require("./modules/profile/profile.module");
const quick_notes_module_1 = require("./modules/quick-notes/quick-notes.module");
const reports_module_1 = require("./modules/reports/reports.module");
const ai_assistant_module_1 = require("./modules/ai-assistant/ai-assistant.module");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({ isGlobal: true }),
            prisma_module_1.PrismaModule,
            auth_module_1.AuthModule,
            documents_module_1.DocumentsModule,
            approvals_module_1.ApprovalsModule,
            invoices_module_1.InvoicesModule,
            quick_notes_module_1.QuickNotesModule,
            reports_module_1.ReportsModule,
            orders_module_1.OrdersModule,
            profile_module_1.ProfileModule,
            ai_assistant_module_1.AiAssistantModule,
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map