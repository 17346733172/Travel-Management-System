import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InvoiceStatus, InvoiceType } from '@prisma/client';
import { INVOICE_STATUS_LABEL_MAP, INVOICE_TYPE_LABEL_MAP } from '../../common/constants/document.constants';
import { formatMoney, toDecimal } from '../../common/utils/money.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeInvoice(inv: any) {
    return {
      ...inv,
      amount: inv.amount?.toString?.() ?? '0.00',
      invoiceTypeLabel: INVOICE_TYPE_LABEL_MAP[inv.invoiceType as InvoiceType] || inv.invoiceType,
      statusLabel: INVOICE_STATUS_LABEL_MAP[inv.status as InvoiceStatus] || inv.status,
    };
  }

  async list(userId: string, status?: InvoiceStatus) {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        userId,
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return invoices.map((i) => this.serializeInvoice(i));
  }

  async create(userId: string, dto: CreateInvoiceDto) {
    const invoiceNo = dto.invoiceNo.trim();
    if (!invoiceNo) {
      throw new BadRequestException('发票号码不能为空');
    }

    const exists = await this.prisma.invoice.findUnique({ where: { invoiceNo } });
    if (exists) {
      throw new ConflictException(`发票号码 ${invoiceNo} 已存在，请勿重复报销或录入`);
    }

    const amountDec = toDecimal(dto.amount);
    if (amountDec.lte(0)) {
      throw new BadRequestException('发票金额必须大于 0');
    }

    const created = await this.prisma.invoice.create({
      data: {
        userId,
        invoiceNo,
        invoiceCode: dto.invoiceCode?.trim() || null,
        invoiceType: dto.invoiceType,
        sellerName: dto.sellerName.trim(),
        sellerTaxNo: dto.sellerTaxNo?.trim() || null,
        amount: formatMoney(amountDec),
        invoiceDate: new Date(dto.invoiceDate),
        status: InvoiceStatus.UNUSED,
      },
    });

    return this.serializeInvoice(created);
  }

  async scanMock(userId: string) {
    const randNo = `26${Date.now().toString().slice(-10)}${Math.floor(1000 + Math.random() * 9000)}`;
    const mockVendors = [
      { name: '北京首汽智行科技有限公司', taxNo: '91110105MA01AA2211', amount: '96.50', type: InvoiceType.RIDE_ITINERARY },
      { name: '上海全季酒店管理有限公司', taxNo: '91310101MA02BB3344', amount: '458.00', type: InvoiceType.E_VAT_NORMAL },
      { name: '北京西站铁路客运服务段', taxNo: '91110106MA03CC5566', amount: '312.00', type: InvoiceType.TRAIN_TICKET },
    ];
    const picked = mockVendors[Math.floor(Math.random() * mockVendors.length)];

    const created = await this.prisma.invoice.create({
      data: {
        userId,
        invoiceNo: randNo,
        invoiceCode: '011002500888',
        invoiceType: picked.type,
        sellerName: picked.name,
        sellerTaxNo: picked.taxNo,
        amount: picked.amount,
        invoiceDate: new Date(),
        status: InvoiceStatus.UNUSED,
      },
    });

    return this.serializeInvoice(created);
  }

  verifyTaxNo(taxNo: string) {
    const clean = taxNo.trim().toUpperCase();
    const validPattern = /^[0-9A-HJ-NPQRTUWXY]{2}\d{6}[0-9A-HJ-NPQRTUWXY]{10}$|^[0-9A-Z]{15,20}$/;
    const isValid = validPattern.test(clean);

    if (!isValid) {
      return {
        valid: false,
        taxNo: clean,
        message: '税号格式不合规，请输入 15、18 或 20 位有效纳税人识别号 / 统一社会信用代码',
      };
    }

    const knownCompanies: Record<string, { companyName: string; status: string; type: string }> = {
      '91110108MA01TUXI88': {
        companyName: '土溪科技有限公司',
        status: '存续（在营）',
        type: '增值税一般纳税人',
      },
      '91110108MA00123456': {
        companyName: '北京滴滴出行科技有限公司',
        status: '存续（在营）',
        type: '增值税一般纳税人',
      },
    };

    const matched = knownCompanies[clean];

    return {
      valid: true,
      taxNo: clean,
      companyName: matched?.companyName ?? `核验企业（税号尾号 ${clean.slice(-4)}）`,
      taxpayerType: matched?.type ?? '增值税一般纳税人',
      registrationStatus: matched?.status ?? '状态正常',
      message: '税号格式校验通过，可正常开具及接收电子发票',
    };
  }
}
