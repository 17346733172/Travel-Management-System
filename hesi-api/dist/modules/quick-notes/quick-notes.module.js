"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuickNotesModule = void 0;
const common_1 = require("@nestjs/common");
const documents_module_1 = require("../documents/documents.module");
const quick_notes_controller_1 = require("./quick-notes.controller");
const quick_notes_service_1 = require("./quick-notes.service");
let QuickNotesModule = class QuickNotesModule {
};
exports.QuickNotesModule = QuickNotesModule;
exports.QuickNotesModule = QuickNotesModule = __decorate([
    (0, common_1.Module)({
        imports: [documents_module_1.DocumentsModule],
        controllers: [quick_notes_controller_1.QuickNotesController],
        providers: [quick_notes_service_1.QuickNotesService],
    })
], QuickNotesModule);
//# sourceMappingURL=quick-notes.module.js.map