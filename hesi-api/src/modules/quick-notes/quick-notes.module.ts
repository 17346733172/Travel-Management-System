import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { QuickNotesController } from './quick-notes.controller';
import { QuickNotesService } from './quick-notes.service';

@Module({
  imports: [DocumentsModule],
  controllers: [QuickNotesController],
  providers: [QuickNotesService],
})
export class QuickNotesModule {}
