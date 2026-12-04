-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('EMPLOYEE', 'MANAGER', 'FINANCE');

-- CreateEnum
CREATE TYPE "TemplateType" AS ENUM ('TRAVEL_EXPENSE', 'TRAVEL_REQUEST', 'PERSONAL_LOAN', 'DAILY_EXPENSE', 'PETTY_CASH', 'TEAM_BUILDING_EXPENSE', 'TEAM_BUILDING_REQUEST');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('PERSONAL', 'DEPARTMENT');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'PENDING_PAYMENT', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ApprovalAction" AS ENUM ('SUBMIT', 'APPROVE', 'REJECT', 'PAY');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('E_VAT_NORMAL', 'E_VAT_SPECIAL', 'TRAIN_TICKET', 'RIDE_ITINERARY');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('UNUSED', 'IN_USE', 'REIMBURSED');

-- CreateEnum
CREATE TYPE "BudgetScope" AS ENUM ('DEPARTMENT', 'PERSONAL');

-- CreateEnum
CREATE TYPE "TravelOrderType" AS ENUM ('FLIGHT', 'HOTEL', 'TRAIN', 'CONSULTATION');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'EMPLOYEE',
    "phone" TEXT,
    "email" TEXT,
    "avatar" TEXT,
    "wallet_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "bank_card_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "template_type" "TemplateType" NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "applicant_id" TEXT NOT NULL,
    "current_approver_id" TEXT,
    "cc_user_ids" JSONB NOT NULL DEFAULT '[]',
    "form_data" JSONB NOT NULL DEFAULT '{}',
    "is_printed" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_logs" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "approver_id" TEXT NOT NULL,
    "action" "ApprovalAction" NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "invoice_no" TEXT NOT NULL,
    "invoice_code" TEXT,
    "invoice_type" "InvoiceType" NOT NULL,
    "seller_name" TEXT NOT NULL,
    "seller_tax_no" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "invoice_date" TIMESTAMP(3) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'UNUSED',
    "document_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quick_notes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expense_type" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "remark" TEXT,
    "converted_doc_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quick_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budgets" (
    "id" TEXT NOT NULL,
    "scope_type" "BudgetScope" NOT NULL,
    "scope_name" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "used_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "frozen_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "travel_orders" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "order_type" "TravelOrderType" NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL,
    "detail_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "travel_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_configs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "shortcuts_json" JSONB NOT NULL DEFAULT '[]',
    "invoice_title_json" JSONB NOT NULL DEFAULT '{}',
    "yishang_card_json" JSONB NOT NULL DEFAULT '{}',
    "delegation_json" JSONB NOT NULL DEFAULT '{}',
    "repayments_json" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "documents_doc_no_key" ON "documents"("doc_no");

-- CreateIndex
CREATE INDEX "documents_applicant_id_status_deleted_at_idx" ON "documents"("applicant_id", "status", "deleted_at");

-- CreateIndex
CREATE INDEX "documents_current_approver_id_status_deleted_at_idx" ON "documents"("current_approver_id", "status", "deleted_at");

-- CreateIndex
CREATE INDEX "documents_created_at_idx" ON "documents"("created_at");

-- CreateIndex
CREATE INDEX "approval_logs_document_id_created_at_idx" ON "approval_logs"("document_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_no_key" ON "invoices"("invoice_no");

-- CreateIndex
CREATE INDEX "invoices_user_id_status_idx" ON "invoices"("user_id", "status");

-- CreateIndex
CREATE INDEX "quick_notes_user_id_created_at_idx" ON "quick_notes"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "budgets_scope_type_scope_name_period_key" ON "budgets"("scope_type", "scope_name", "period");

-- CreateIndex
CREATE INDEX "travel_orders_user_id_created_at_idx" ON "travel_orders"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_configs_user_id_key" ON "user_configs"("user_id");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_current_approver_id_fkey" FOREIGN KEY ("current_approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_logs" ADD CONSTRAINT "approval_logs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_logs" ADD CONSTRAINT "approval_logs_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quick_notes" ADD CONSTRAINT "quick_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "travel_orders" ADD CONSTRAINT "travel_orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_configs" ADD CONSTRAINT "user_configs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

