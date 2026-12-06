import {
  PrismaClient,
  UserRole,
  TemplateType,
  ExpenseCategory,
  DocumentStatus,
  ApprovalAction,
  InvoiceType,
  InvoiceStatus,
  BudgetScope,
  TravelOrderType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('123456', 10);

  const liujinyong = await prisma.user.upsert({
    where: { username: 'liujinyong' },
    update: {},
    create: {
      username: 'liujinyong',
      passwordHash,
      name: '刘金镛',
      department: '土溪',
      title: '项目经理',
      role: UserRole.EMPLOYEE,
      phone: '13800138001',
      email: 'liujinyong@tuxi.example.com',
      walletBalance: '1260.00',
      bankCardJson: {
        bankName: '招商银行',
        cardNoTail: '6821',
        holderName: '刘金镛',
      },
    },
  });

  const manager = await prisma.user.upsert({
    where: { username: 'manager' },
    update: {},
    create: {
      username: 'manager',
      passwordHash,
      name: '张明',
      department: '土溪',
      title: '部门主管',
      role: UserRole.MANAGER,
      phone: '13800138002',
      email: 'zhangming@tuxi.example.com',
      walletBalance: '0.00',
      bankCardJson: {
        bankName: '中国工商银行',
        cardNoTail: '3390',
        holderName: '张明',
      },
    },
  });

  const finance = await prisma.user.upsert({
    where: { username: 'finance' },
    update: {},
    create: {
      username: 'finance',
      passwordHash,
      name: '王芳',
      department: '财务部',
      title: '高级财务专员',
      role: UserRole.FINANCE,
      phone: '13800138003',
      email: 'wangfang@tuxi.example.com',
      walletBalance: '0.00',
      bankCardJson: {
        bankName: '中国建设银行',
        cardNoTail: '9105',
        holderName: '王芳',
      },
    },
  });

  const defaultShortcuts = [
    { key: 'requests', label: '申请事项', enabled: true },
    { key: 'to_print', label: '待我打印', enabled: true },
    { key: 'cc_me', label: '抄送我的', enabled: true },
    { key: 'to_pay', label: '待我支付', enabled: true },
  ];

  const defaultInvoiceTitle = {
    companyName: '土溪科技有限公司',
    taxNo: '91110108MA01TUXI88',
    address: '北京市海淀区中关村软件园 8 号楼',
    phone: '010-82886600',
    bankName: '招商银行北京中关村支行',
    bankAccount: '110908888810101',
  };

  for (const u of [liujinyong, manager, finance]) {
    await prisma.userConfig.upsert({
      where: { userId: u.id },
      update: {},
      create: {
        userId: u.id,
        shortcutsJson: defaultShortcuts,
        invoiceTitleJson: defaultInvoiceTitle,
        yishangCardJson: {
          cardNo: '6225 **** **** 8820',
          status: '已激活',
          monthlyLimit: '20000.00',
          availableLimit: '18500.00',
        },
        delegationJson: {
          enabled: false,
          delegateUserId: null,
          delegateUserName: '',
          startDate: '',
          endDate: '',
        },
        repaymentsJson: [
          {
            id: 'rep-1',
            loanDocNo: 'JK202611001',
            amount: '500.00',
            repaidAt: '2026-11-20',
            method: '银行卡转账',
            status: '已核销',
          },
        ],
      },
    });
  }

  // 初始化部门与个人预算
  const now = new Date();
  const yearStr = String(now.getFullYear());
  const monthStr = `${yearStr}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  const quarterStr = `${yearStr}-Q${quarter}`;

  const budgetSeeds = [
    {
      scopeType: BudgetScope.DEPARTMENT,
      scopeName: '土溪',
      period: monthStr,
      totalAmount: '50000.00',
      usedAmount: '3280.00',
      frozenAmount: '1450.00',
    },
    {
      scopeType: BudgetScope.DEPARTMENT,
      scopeName: '土溪',
      period: quarterStr,
      totalAmount: '150000.00',
      usedAmount: '12450.00',
      frozenAmount: '1450.00',
    },
    {
      scopeType: BudgetScope.PERSONAL,
      scopeName: '刘金镛',
      period: monthStr,
      totalAmount: '10000.00',
      usedAmount: '1820.00',
      frozenAmount: '860.00',
    },
    {
      scopeType: BudgetScope.DEPARTMENT,
      scopeName: '财务部',
      period: monthStr,
      totalAmount: '30000.00',
      usedAmount: '1200.00',
      frozenAmount: '0.00',
    },
  ];

  for (const b of budgetSeeds) {
    await prisma.budget.upsert({
      where: {
        scopeType_scopeName_period: {
          scopeType: b.scopeType,
          scopeName: b.scopeName,
          period: b.period,
        },
      },
      update: {},
      create: b,
    });
  }

  // 初始化发票台账
  await prisma.invoice.upsert({
    where: { invoiceNo: '26110099887766554401' },
    update: {},
    create: {
      userId: liujinyong.id,
      invoiceNo: '26110099887766554401',
      invoiceCode: '011002400111',
      invoiceType: InvoiceType.E_VAT_NORMAL,
      sellerName: '北京滴滴出行科技有限公司',
      sellerTaxNo: '91110108MA00123456',
      amount: '128.50',
      invoiceDate: new Date(now.getFullYear(), now.getMonth(), 2),
      status: InvoiceStatus.UNUSED,
    },
  });

  await prisma.invoice.upsert({
    where: { invoiceNo: '26110099887766554402' },
    update: {},
    create: {
      userId: liujinyong.id,
      invoiceNo: '26110099887766554402',
      invoiceType: InvoiceType.TRAIN_TICKET,
      sellerName: '中国铁路北京局集团有限公司',
      amount: '553.00',
      invoiceDate: new Date(now.getFullYear(), now.getMonth(), 1),
      status: InvoiceStatus.IN_USE,
    },
  });

  // 初始化随手记
  const existingNotes = await prisma.quickNote.count({ where: { userId: liujinyong.id } });
  if (existingNotes === 0) {
    await prisma.quickNote.createMany({
      data: [
        {
          userId: liujinyong.id,
          expenseType: '市内交通',
          amount: '64.00',
          occurredAt: now,
          remark: '拜访客户打车往返',
        },
        {
          userId: liujinyong.id,
          expenseType: '工作餐饮',
          amount: '198.00',
          occurredAt: now,
          remark: '项目沟通工作简餐',
        },
      ],
    });
  }

  // 初始化单据（含审批中、待支付、已完成、申请事项）
  const doc1 = await prisma.document.upsert({
    where: { docNo: 'CL20261201001' },
    update: {},
    create: {
      docNo: 'CL20261201001',
      templateType: TemplateType.TRAVEL_EXPENSE,
      category: ExpenseCategory.PERSONAL,
      title: '上海客户现场调研差旅报销',
      amount: '860.00',
      status: DocumentStatus.PENDING_APPROVAL,
      applicantId: liujinyong.id,
      currentApproverId: manager.id,
      ccUserIds: [finance.id],
      formData: {
        city: '上海',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
        reason: '客户系统调研与需求确认',
        items: [
          { name: '高铁二等座', amount: '553.00' },
          { name: '商务酒店住宿', amount: '307.00' },
        ],
      },
      isPrinted: false,
    },
  });

  // 关联票据到 doc1
  await prisma.invoice.updateMany({
    where: { invoiceNo: '26110099887766554402' },
    data: { documentId: doc1.id, status: InvoiceStatus.IN_USE },
  });

  const existingLogs1 = await prisma.approvalLog.count({ where: { documentId: doc1.id } });
  if (existingLogs1 === 0) {
    await prisma.approvalLog.create({
      data: {
        documentId: doc1.id,
        approverId: liujinyong.id,
        action: ApprovalAction.SUBMIT,
        comment: '提交差旅报销单，请领导审批',
      },
    });
  }

  const doc2 = await prisma.document.upsert({
    where: { docNo: 'RC20261125002' },
    update: {},
    create: {
      docNo: 'RC20261125002',
      templateType: TemplateType.DAILY_EXPENSE,
      category: ExpenseCategory.PERSONAL,
      title: '办公耗材与客户接待费用报销',
      amount: '420.00',
      status: DocumentStatus.PENDING_PAYMENT,
      applicantId: liujinyong.id,
      currentApproverId: finance.id,
      ccUserIds: [manager.id],
      formData: {
        expenseType: '办公/接待',
        reason: '打印纸及客户茶歇采购',
      },
      isPrinted: false,
    },
  });

  const existingLogs2 = await prisma.approvalLog.count({ where: { documentId: doc2.id } });
  if (existingLogs2 === 0) {
    await prisma.approvalLog.createMany({
      data: [
        {
          documentId: doc2.id,
          approverId: liujinyong.id,
          action: ApprovalAction.SUBMIT,
          comment: '提交日常报销',
        },
        {
          documentId: doc2.id,
          approverId: manager.id,
          action: ApprovalAction.APPROVE,
          comment: '情况属实，同意报销，转财务打款',
        },
      ],
    });
  }

  const doc3 = await prisma.document.upsert({
    where: { docNo: 'TJ20261118003' },
    update: {},
    create: {
      docNo: 'TJ20261118003',
      templateType: TemplateType.TEAM_BUILDING_EXPENSE,
      category: ExpenseCategory.DEPARTMENT,
      title: '土溪部门月度团建报销',
      amount: '1820.00',
      status: DocumentStatus.COMPLETED,
      applicantId: liujinyong.id,
      currentApproverId: null,
      ccUserIds: [manager.id],
      formData: {
        participants: 8,
        location: '怀柔户外拓展基地',
        reason: '季度项目复盘暨团队建设',
      },
      isPrinted: true,
    },
  });

  const existingLogs3 = await prisma.approvalLog.count({ where: { documentId: doc3.id } });
  if (existingLogs3 === 0) {
    await prisma.approvalLog.createMany({
      data: [
        {
          documentId: doc3.id,
          approverId: liujinyong.id,
          action: ApprovalAction.SUBMIT,
          comment: '提交团建报销',
        },
        {
          documentId: doc3.id,
          approverId: manager.id,
          action: ApprovalAction.APPROVE,
          comment: '同意',
        },
        {
          documentId: doc3.id,
          approverId: finance.id,
          action: ApprovalAction.PAY,
          comment: '已完成打款，流水号 PAY202611200088',
        },
      ],
    });
  }

  // 初始化商旅订单
  const existingOrders = await prisma.travelOrder.count({ where: { userId: liujinyong.id } });
  if (existingOrders === 0) {
    await prisma.travelOrder.create({
      data: {
        userId: liujinyong.id,
        orderType: TravelOrderType.TRAIN,
        title: 'G11 北京南 → 上海虹桥',
        amount: '553.00',
        status: '已出票（企业免垫付）',
        detailJson: {
          departure: '北京南',
          arrival: '上海虹桥',
          date: '2026-12-01',
          seat: '二等座 06车12F',
        },
      },
    });
  }

  // 初始化 L2 权威纠错 FAQ（幂等）
  const faqSeeds = [
    {
      id: 'faq-hesi-title-bug',
      question: '费控出差申请单标题不能填写，提示标题不可为空怎么办？',
      answer:
        '现象：标题显示只读或为空但提示必填。\n原因：费控系统前端渲染未及时触发自动生成逻辑。\n第一优先解法：点击【存为草稿】→ 退出页面 → 重新进入该草稿，标题会自动填充，即可正常提交。请勿手动强行填写。',
      systemTag: '费控',
      keywords: '费控,标题,不可为空,不能填写,无法提交,草稿,只读,无需填写',
      priority: 120,
      createdBy: 'system',
    },
    {
      id: 'faq-hesi-title-rule',
      question: '费控出差申请单的标题是怎么构成的？',
      answer:
        '系统自动拼接为：提交人 + 单据模板名称 + 出差起止日期 + 天数 + 出差事由。请确保“出差起止日期”与“出差事由”已填完整；若仍未生成，存草稿后退出重进即可。',
      systemTag: '费控',
      keywords: '标题构成,标题规则,自动生成,出差事由,起止日期,单据模板',
      priority: 110,
      createdBy: 'system',
    },
    {
      id: 'faq-train-ticket-pay',
      question: '买火车票需要提前开通支付宝企业支付吗？怎么购票和报销？',
      answer:
        '无需开通支付宝企业支付。商旅平台企业统一结算仅支持机票、酒店、用车三类；火车票需在12306官网/APP个人支付购票（仍需在申请单提报火车行程），事后在差旅报销单上传12306电子发票（PDF）报销。',
      systemTag: '12306',
      keywords: '火车票,高铁,支付宝,企业支付,12306,报销,电子发票',
      priority: 115,
      createdBy: 'system',
    },
    {
      id: 'faq-beisen-attendance',
      question: '北森考勤反写异常/出差考勤未同步怎么处理？',
      answer:
        '请核对出差申请单是否已审批通过；若已通过仍未反写考勤，请提供【出差申请单号】和【未同步的考勤日期/时段】，行政与HRIS同事可协助补写同步。',
      systemTag: '北森',
      keywords: '北森,考勤,异常,反写,同步,未写入,出差申请单号',
      priority: 105,
      createdBy: 'system',
    },
    {
      id: 'faq-corp-hotel-rule',
      question: '预订协议酒店有什么注意事项？',
      answer:
        '请在「订购·企业商旅」或公司协议酒店入口预订，并务必选择“公司协议价”房型（支持企业直结免垫付）；避免按市场价预订导致超差标无法全额报销。',
      systemTag: '费控',
      keywords: '协议酒店,协议价,订购,住宿,超标,直结',
      priority: 100,
      createdBy: 'system',
    },
  ];

  for (const faq of faqSeeds) {
    await prisma.aiFaq.upsert({
      where: { id: faq.id },
      update: {
        question: faq.question,
        answer: faq.answer,
        systemTag: faq.systemTag,
        keywords: faq.keywords,
        priority: faq.priority,
      },
      create: faq,
    });
  }

  // 初始化 L3 制度知识文档库（幂等）
  const docSeeds = [
    {
      id: 'doc-training-v3-train',
      docTitle: '2026精智商旅使用培训V3.0',
      sectionTitle: '交通与火车票预订规范',
      content:
        '出差需在费控平台先提交《差旅申请单》，审批通过后方可预订。企业统一结算仅覆盖机票、酒店、用车三类产品；火车票不支持平台企业支付，需在申请单提报行程后线下通过12306自行购票并个人支付，返程后凭12306电子发票（PDF）关联出差申请单在《差旅报销单》中报销。',
      systemTag: '12306',
      sourceUrl: '#doc-training-v3-train',
      keywords: '商旅规范,培训,出差申请,机票,酒店,用车,火车票,12306,企业结算',
    },
    {
      id: 'doc-training-v3-reimburse',
      docTitle: '2026精智商旅使用培训V3.0',
      sectionTitle: '差旅报销与发票合规要求',
      content:
        '发起《差旅报销单》时应优先从“我的票夹”勾选未使用发票（支持电子普通发票、电子专用发票、铁路电子客票及网约车行程单），系统自动防重校验并汇总金额。发票抬头须与公司纳税人资质一致，可通过“校验税号”工具核验。',
      systemTag: '费控',
      sourceUrl: '#doc-training-v3-reimburse',
      keywords: '差旅报销,发票,票夹,防重,税号,专票,普票,网约车行程单',
    },
    {
      id: 'doc-approval-flow',
      docTitle: '公司费控审批与打款规范',
      sectionTitle: '单据审批流转规则',
      content:
        '个人费用单据与部门费用单据提交后，首先流转至所属部门主管（MANAGER）审批；审批通过后进入财务（FINANCE）复核与打款阶段（待我支付），财务确认打款后状态更新为已完成并扣减对应部门/个人预算。',
      systemTag: '费控',
      sourceUrl: '#doc-approval-flow',
      keywords: '审批流程,部门主管,财务,打款,预算,状态,待我审批,待我支付',
    },
    {
      id: 'doc-beisen-sync',
      docTitle: '北森考勤与费控出差联动说明',
      sectionTitle: '考勤反写机制',
      content:
        '费控《差旅申请单》审批通过后，系统会定时将出差起止时间同步至北森考勤系统生成出差记录。若存在跨天修改或网络延迟导致考勤未反写，需记录出差单号与异常考勤时间交由HR/行政处理。',
      systemTag: '北森',
      sourceUrl: '#doc-beisen-sync',
      keywords: '北森,考勤,反写,联动,出差申请单,同步延迟',
    },
  ];

  for (const d of docSeeds) {
    await prisma.aiKnowledgeDoc.upsert({
      where: { id: d.id },
      update: {
        docTitle: d.docTitle,
        sectionTitle: d.sectionTitle,
        content: d.content,
        systemTag: d.systemTag,
        keywords: d.keywords,
      },
      create: d,
    });
  }

  // 初始化真实差标表（幂等）
  const standardSeeds = [
    {
      rankCode: 'EMPLOYEE',
      rankLabel: '员工 / 项目经理（P/M1 基准）',
      cityTier: '一线城市',
      trainSeat: '高铁二等座',
      flightClass: '经济舱',
      hotelLimit: '500.00',
      mealAllowance: '120.00',
      remark: '适用于北京、上海、广州、深圳、杭州等一线/新一线核心城市',
    },
    {
      rankCode: 'EMPLOYEE',
      rankLabel: '员工 / 项目经理（P/M1 基准）',
      cityTier: '二线及其他城市',
      trainSeat: '高铁二等座',
      flightClass: '经济舱',
      hotelLimit: '380.00',
      mealAllowance: '100.00',
      remark: '适用于武汉、东莞、成都、苏州等二线及驻厂城市',
    },
    {
      rankCode: 'MANAGER',
      rankLabel: '部门主管（M2+）',
      cityTier: '一线城市',
      trainSeat: '高铁一等座 / 二等座',
      flightClass: '经济舱',
      hotelLimit: '650.00',
      mealAllowance: '150.00',
      remark: '部门主管一线城市差旅标准',
    },
    {
      rankCode: 'MANAGER',
      rankLabel: '部门主管（M2+）',
      cityTier: '二线及其他城市',
      trainSeat: '高铁一等座 / 二等座',
      flightClass: '经济舱',
      hotelLimit: '480.00',
      mealAllowance: '120.00',
      remark: '部门主管二线及以下城市差旅标准',
    },
    {
      rankCode: 'FINANCE',
      rankLabel: '财务专员 / 职能序列',
      cityTier: '一线城市',
      trainSeat: '高铁二等座',
      flightClass: '经济舱',
      hotelLimit: '500.00',
      mealAllowance: '120.00',
      remark: '职能序列一线城市差旅标准',
    },
    {
      rankCode: 'FINANCE',
      rankLabel: '财务专员 / 职能序列',
      cityTier: '二线及其他城市',
      trainSeat: '高铁二等座',
      flightClass: '经济舱',
      hotelLimit: '380.00',
      mealAllowance: '100.00',
      remark: '职能序列二线及以下城市差旅标准',
    },
  ];

  for (const s of standardSeeds) {
    await prisma.travelStandard.upsert({
      where: {
        rankCode_cityTier: {
          rankCode: s.rankCode,
          cityTier: s.cityTier,
        },
      },
      update: {},
      create: s,
    });
  }

  // 初始化企业协议酒店表（幂等）
  const hotelSeeds = [
    {
      id: 'hotel-sh-1',
      city: '上海',
      area: '陆家嘴/张杨路商圈',
      hotelName: '全季酒店（上海陆家嘴张杨路店）',
      roomType: '高级大床房',
      corpPrice: '468.00',
      breakfastIncluded: true,
      distanceNote: '距张杨路办公点约 1.1km',
      bookingChannel: '订购·企业商旅（企业直结）',
      remark: '符合一线城市差标，含双早',
    },
    {
      id: 'hotel-sh-2',
      city: '上海',
      area: '虹桥枢纽',
      hotelName: '亚朵酒店（上海虹桥枢纽店）',
      roomType: '雅致大床房',
      corpPrice: '490.00',
      breakfastIncluded: true,
      distanceNote: '距虹桥站约 2.3km',
      bookingChannel: '订购·企业商旅（企业直结）',
      remark: '适合早晚班高铁/航班衔接',
    },
    {
      id: 'hotel-wh-1',
      city: '武汉',
      area: '光谷软件园/工厂周边',
      hotelName: '全季酒店（武汉光谷软件园店）',
      roomType: '高级大床房',
      corpPrice: '360.00',
      breakfastIncluded: true,
      distanceNote: '距武汉工厂约 1.8km',
      bookingChannel: '订购·企业商旅（企业直结）',
      remark: '驻厂推荐协议酒店，含早',
    },
    {
      id: 'hotel-wh-2',
      city: '武汉',
      area: '关山大道',
      hotelName: '汉庭酒店（武汉关山大道店）',
      roomType: '舒适双床房',
      corpPrice: '298.00',
      breakfastIncluded: true,
      distanceNote: '距武汉工厂约 2.5km',
      bookingChannel: '订购·企业商旅（企业直结）',
      remark: '高性价比协议房型',
    },
    {
      id: 'hotel-dg-1',
      city: '东莞',
      area: '桥头镇',
      hotelName: '维也纳国际酒店（东莞桥头店）',
      roomType: '豪华大床房',
      corpPrice: '280.00',
      breakfastIncluded: true,
      distanceNote: '距桥头镇莲城工业区约 1.2km',
      bookingChannel: '订购·企业商旅（企业直结）',
      remark: '支持企业直结免垫付',
    },
    {
      id: 'hotel-bj-1',
      city: '北京',
      area: '海淀中关村软件园',
      hotelName: '桔子水晶酒店（北京中关村软件园店）',
      roomType: '行政大床房',
      corpPrice: '485.00',
      breakfastIncluded: true,
      distanceNote: '距中关村软件园8号楼约 900m',
      bookingChannel: '订购·企业商旅（企业直结）',
      remark: '总部周边协议酒店',
    },
  ];

  for (const h of hotelSeeds) {
    await prisma.corpHotel.upsert({
      where: { id: h.id },
      update: {
        area: h.area,
        hotelName: h.hotelName,
        roomType: h.roomType,
        corpPrice: h.corpPrice,
        breakfastIncluded: h.breakfastIncluded,
        distanceNote: h.distanceNote,
        bookingChannel: h.bookingChannel,
        remark: h.remark,
      },
      create: h,
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
