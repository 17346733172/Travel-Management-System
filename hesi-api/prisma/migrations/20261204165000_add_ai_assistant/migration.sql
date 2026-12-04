-- CreateTable
CREATE TABLE "ai_faqs" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "system_tag" TEXT NOT NULL DEFAULT '通用',
    "keywords" TEXT NOT NULL DEFAULT '',
    "priority" INTEGER NOT NULL DEFAULT 100,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL DEFAULT 'system',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_faqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_knowledge_docs" (
    "id" TEXT NOT NULL,
    "doc_title" TEXT NOT NULL,
    "section_title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "system_tag" TEXT NOT NULL DEFAULT '通用',
    "source_url" TEXT,
    "keywords" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_knowledge_docs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "travel_standards" (
    "id" TEXT NOT NULL,
    "rank_code" TEXT NOT NULL,
    "rank_label" TEXT NOT NULL,
    "city_tier" TEXT NOT NULL,
    "train_seat" TEXT NOT NULL,
    "flight_class" TEXT NOT NULL,
    "hotel_limit" DECIMAL(10,2) NOT NULL,
    "meal_allowance" DECIMAL(10,2) NOT NULL,
    "remark" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "travel_standards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corp_hotels" (
    "id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "hotel_name" TEXT NOT NULL,
    "room_type" TEXT NOT NULL,
    "corp_price" DECIMAL(10,2) NOT NULL,
    "breakfast_included" BOOLEAN NOT NULL DEFAULT true,
    "distance_note" TEXT NOT NULL,
    "booking_channel" TEXT NOT NULL,
    "remark" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corp_hotels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '新对话',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "images_json" JSONB NOT NULL DEFAULT '[]',
    "cards_json" JSONB NOT NULL DEFAULT '[]',
    "citations_json" JSONB NOT NULL DEFAULT '[]',
    "trace_meta_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_faqs_is_active_system_tag_idx" ON "ai_faqs"("is_active", "system_tag");

-- CreateIndex
CREATE INDEX "ai_knowledge_docs_is_active_system_tag_idx" ON "ai_knowledge_docs"("is_active", "system_tag");

-- CreateIndex
CREATE UNIQUE INDEX "travel_standards_rank_code_city_tier_key" ON "travel_standards"("rank_code", "city_tier");

-- CreateIndex
CREATE INDEX "corp_hotels_city_is_active_idx" ON "corp_hotels"("city", "is_active");

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_updated_at_idx" ON "ai_conversations"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
