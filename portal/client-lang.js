'use strict';
// 发给客户 / 师傅 / 厂家的链接页面：左下角「中文 / EN」切换，选一次后所有客户页面都记住。
// 只替换整段完全一致的界面文字（或带 {} 数字/日期的固定句式），客户姓名、地址、清单内容等数据保持原样。
// 「中文」时恢复原文。弹窗（alert / confirm）同样翻译。
(function(){
 const KEY='houzy_client_lang';
 const T={
 // —— 页面标题与品牌
 'HOUZY HOME · 减项签署':'HOUZY HOME · Deduction Signing','HOUZY HOME · 合同签署':'HOUZY HOME · Contract Signing','HOUZY HOME · 定制确认签名':'HOUZY HOME · Custom Order Confirmation',
 'HOUZY HOME · 已签减项确认单':'HOUZY HOME · Signed Deduction Form','HOUZY HOME · 已签新增项目确认单':'HOUZY HOME · Signed Variation Form','HOUZY HOME · 我的整装档案':'HOUZY HOME · My Renovation File',
 'HOUZY HOME · 新增项目签署':'HOUZY HOME · Variation Signing','HOUZY HOME · 施工图纸':'HOUZY HOME · Design Drawings','HOUZY HOME · 核对签字':'HOUZY HOME · Check & Sign',
 '合屋 · 原合同减项签署':'HOUZY · Contract Deduction Signing','合屋 · 定制确认签名':'HOUZY · Custom Order Confirmation','合屋 · 我的整装档案':'HOUZY · My Renovation File','合屋 · 新增项目签署':'HOUZY · Variation Signing',
 '合屋 · 施工图纸':'HOUZY · Design Drawings','合屋 · 核对签字':'HOUZY · Check & Sign','合屋 · 装修合同签署':'HOUZY · Renovation Contract Signing',
 // —— 档案页章节与标语
 '01 / 合同与工程范围':'01 / Contract & Scope','02 / 实际付款进度':'02 / Payments','03 / 新增项目确认':'03 / Variations','04 / 工程履约':'04 / Works Progress','05 / 验收与部件质保':'05 / Handover & Warranty',
 '一份项目档案':'One project file','交付之后，依然有据':'Records that remain after handover','交付之后，约定仍然清晰。':'After handover, every term remains clear.','你的家，每一步都清楚。':'Your home, clear at every step.',
 '先核对，再亲手确认':'Check first, then confirm in your own hand','合同、款项、工程与质保，集中在同一份档案。':'Contract, payments, works and warranty — all in one file.','每一份约定，都有原件可查。':'Every agreement, backed by the original.',
 '每一笔进款，都看得到。':'Every payment, visible to you.','每次进款，都有记录':'Every payment is recorded','新增的每一项，由你确认。':'Every addition is confirmed by you.','范围与约定，一次看清':'Scope and terms at a glance',
 '进展清楚，等待更安心。':'Clear progress, greater peace of mind.','让家的每一步，有据可查。':'Every step of your home, on record.','连接合同、款项与交付':'Connecting contract, payments and handover',
 '按章节查看 · 随时刷新档案':'View by section · refresh at any time','项目章节':'Sections','跳到项目内容':'Skip to project content','可自由切换章节继续查看':'You may switch between sections freely',
 '五个章节已导览完成':'All five sections have been shown','▷ 自动导览':'▷ Guided tour','Ⅱ 暂停导览':'Ⅱ Pause tour','{}秒后结束导览':'Tour ends in {1}s','{}秒后进入{}':'{2} in {1}s','正在导览 · {}/5 {}':'Touring · {1}/5 {2}',
 '请先完成当前签署或重新核对签署内容，再开始导览。':'Please finish or re-check the current signing before starting the tour.',
 '我的整装档案':'My Renovation File','我的整装项目':'My Renovation Project','我的项目档案':'My Project File','我的工程与产品清单':'My Works & Products List','整装项目':'Renovation project',
 '仅向业主及授权联系人提供此项目链接。款项与进度以门店核对记录为准。':'This link is for the owner and authorised contacts only. Payments and progress are as verified by the store.',
 '项目档案已更新，付款与工程状态以门店记录为准。':'Project file updated. Payment and works status are as recorded by the store.','项目档案已读取。请按章节查看合同、款项、工程与质保。':'Project file loaded. Please view the contract, payments, works and warranty by section.',
 '项目资料有更新，请先完成或重新核对当前签署，再刷新档案。':'Project details have changed. Please finish or re-check the current signing, then refresh.','项目资料正在更新，请稍后刷新，暂保留上次读取的内容。':'Project details are updating. Please refresh shortly; the last loaded version is shown.',
 '部分档案暂时无法同步，请刷新重试；下方保留上次读取内容。':'Part of the file could not be synced. Please refresh; the last loaded version is shown below.','工程明细暂时无法同步，请刷新档案或联系门店核对；其他已读取资料仍可查看。':'Works details could not be synced. Please refresh or contact the store; other loaded details remain available.',
 '刷新档案':'Refresh','已与门店同步 ·':'Synced with store ·','· 每30分钟自动更新':'· updates every 30 minutes','最近更新':'Last updated','正在读取项目档案…':'Loading project file…','正在读取…':'Loading…',
 '暂时无法读取项目，请联系HOUZY核对链接。':'The project cannot be loaded right now. Please contact HOUZY to check the link.','项目尚未确认或链接已失效，请联系HOUZY。':'The project is not yet confirmed or the link has expired. Please contact HOUZY.',
 '项目链接已失效或尚未确认，请返回手机号查询或联系门店。':'This link has expired or the project is not yet confirmed. Please look up by phone number or contact the store.','请使用HOUZY发送的完整项目链接，或返回手机号查询。':'Please use the full project link sent by HOUZY, or look up by phone number.',
 '返回手机号查询 ↗':'Look up by phone ↗','联系 HOUZY 售后 ↗':'Contact HOUZY after-sales ↗','项目地址：{}':'Address: {1}','项目状态：{}':'Project status: {1}','主合同：{}':'Main contract: {1}',
 // —— 合同
 '合同全文':'Full contract','合同签署':'Contract signing','装修合同电子签署':'Renovation contract e-signing','电子签名签署合同':'Sign the contract electronically','合同手写签名':'Contract signature','查看合同':'View contract','查看原合同 PDF ↗':'View original contract PDF ↗',
 '整装工程合同原件':'Original renovation contract','打开归档合同，核对工程清单、材料规格与双方约定。':'Open the filed contract to check the works list, material specifications and agreed terms.','查看门店归档的原合同，逐项核对工程与产品清单。':'View the original contract filed by the store and check each item.',
 '合同已确认':'Contract confirmed','合同已于 {} 由 {} 签署。':'The contract was signed by {2} on {1}.','合同金额':'Contract amount','合同总价':'Contract price','合同总额':'Contract total','合同第 {} 页':'Contract page {1}',
 '请业主本人阅读合同并签名。':'The owner is kindly requested to read and sign the contract in person.','请完整阅读以下合同各页，再在页面底部签名。':'Please read every page of the contract below, then sign at the bottom.',
 '验证业主手机号后显示合同全文。签名后由门店会签，签名页附在合同末尾归档。':'The full contract is shown after verifying the owner\'s phone number. After you sign, the store countersigns and the signature page is filed at the end of the contract.',
 '本合同只能由业主本人签署。请输入业主登记手机号的':'This contract may only be signed by the owner. Please enter the last four digits of the owner\'s registered phone number','，验证后显示合同全文。':' to view the full contract.',
 '我是合同业主 {} 本人，已阅读上方合同全部 {} 页，同意合同全部条款，并以手写电子签名签署。':'I am {1}, the owner named in this contract. I have read all {2} pages above, agree to all its terms, and sign with my handwritten electronic signature.',
 '正在加载合同全文…':'Loading the full contract…','正在读取合同…':'Loading contract…','正在准备临时合同链接…':'Preparing a temporary contract link…','合同链接已准备，有效期2分钟。':'The contract link is ready and valid for 2 minutes.',
 '合同链接无效，请联系HOUZY。':'This contract link is invalid. Please contact HOUZY.','暂时无法打开合同，请稍后重试或联系HOUZY。':'The contract cannot be opened right now. Please try again later or contact HOUZY.',
 '合同文件加载失败，请刷新页面重新验证。':'The contract file failed to load. Please refresh and verify again.','合同文件校验失败，不能签署。请联系门店。':'The contract file failed verification and cannot be signed. Please contact the store.',
 '门店会签后，已签合同PDF可在您的客户页面查看。':'Once the store countersigns, the signed contract PDF will be available on your customer page.','门店店长会签后，已签合同PDF可在您的客户页面查看。':'Once the store manager countersigns, the signed contract PDF will be available on your customer page.',
 '请使用门店发送的完整合同签署链接。':'Please use the full contract signing link sent by the store.','验证并查看合同':'Verify and view contract','返回合同 →':'Back to contract →','第 1 项 · 查看合同':'Item 1 · View contract',
 '合同付款计划':'Contract payment plan','合同分期与增项':'Contract instalments & variations','合同尚未归档付款计划，请联系门店核对期数、节点及金额。':'The payment plan has not been filed yet. Please contact the store to confirm instalments, milestones and amounts.',
 // —— 付款
 '付款进度':'Payment progress','付款状态':'Payment status','付款计划（{}期）':'Payment plan ({1} instalments)','付款节点：{}':'Payment milestone: {1}','付款待核对':'Payment pending verification','待核对付款':'Payments pending verification',
 '分期付款单':'Instalment statement','下载本期付款单':'Download this instalment statement','下载本增项付款单':'Download this variation statement','增项付款单':'Variation statement','刷新付款状态':'Refresh payment status',
 '已付 {}':'Paid {1}','已付清':'Paid in full','尚未付清':'Not yet paid in full','部分付款':'Partly paid','待付款':'Awaiting payment','已结清':'Settled','累计已确认收款':'Total confirmed received','已确认收款':'Confirmed received','已确认退款':'Confirmed refunds','已确认净付款':'Confirmed net paid',
 '累计已收 {} · 已退款 {}':'Received {1} · Refunded {2}','收退款明细（{}笔）':'Receipts & refunds ({1})','暂无已登记收退款。':'No receipts or refunds recorded yet.','尚未登记实际收款':'No payments recorded yet','正在读取实际收款…':'Loading payments…',
 '应付按合同约定，已付按门店确认的实际收退款记录。':'Amounts due follow the contract; amounts paid follow the receipts and refunds confirmed by the store.','以门店实际确认的收退款记录为准':'Based on receipts and refunds confirmed by the store',
 '付款计划与实际付款分别记录，待核对现金尚未计入已付。':'The payment plan and actual payments are recorded separately; cash pending verification is not yet counted as paid.',
 '系统尚无实际收款记录。历史已付款请门店核对后补登，合同分期计划不会自动算作已付款。':'No payments are recorded yet. Earlier payments will be added after the store verifies them; the instalment plan is not counted as paid automatically.',
 '一笔转账可以归到一个或多个付款节点；节点已付金额以确认收款减退款计算。':'One transfer may cover one or more milestones; the paid amount of a milestone is confirmed receipts less refunds.',
 '有{}笔收退款尚未指定付款节点，请门店核对归期。整单收退款仍按实际确认状态汇总。':'{1} receipt(s)/refund(s) are not yet assigned to a milestone; the store will review them. Project totals still follow the confirmed records.',
 '项目另有 {} 已确认但未归期的款项，请先联系门店核对，避免重复付款。':'The project has a further {1} confirmed but not yet assigned. Please check with the store first to avoid paying twice.',
 '{}有待核对付款，请先与门店确认，避免重复付款。':'{1}There is a payment pending verification. Please check with the store first to avoid paying twice.','{}付款单已按最新已确认收款生成。若刚完成付款，请重新下载查看最新状态。':'{1}This statement reflects the latest confirmed payments. If you have just paid, please download it again later.',
 '现金待店长核对：{}，尚未计入已付款。':'Cash pending store manager verification: {1}, not yet counted as paid.','现金待核对':'Cash pending verification','· 现金待核对':'· cash pending verification','待核对':'Pending verification','待门店核对':'Pending store verification','待店长核对':'Pending store manager verification','待指定付款节点':'Milestone to be assigned','多节点归款：{}':'Split across milestones: {1}',
 '本期':'This instalment','本期应付':'Due this instalment','本期已付':'Paid this instalment','本期还差':'Remaining this instalment','本期已付清':'This instalment is paid in full','本期部分付款':'This instalment is partly paid','本期待登记付款':'No payment recorded for this instalment',
 '本项':'This item','本项应付':'Due for this item','本项还差':'Remaining for this item','本增项':'This variation','本增项已付':'Paid for this variation','本增项已付清':'This variation is paid in full','本增项还差':'Remaining for this variation','本增项部分付款':'This variation is partly paid','本增项待登记付款':'No payment recorded for this variation',
 '期数':'Instalment','期':'instalment(s)','{} 期':'{1} instalments','{} 期 · {}':'{1} instalments · {2}','第 {} 期':'Instalment {1}','原合同第 {} 期':'Contract instalment {1}','原合同第{}期':'Contract instalment {1}','原合同分期':'Contract instalments','原合同本期':'Contract amount this instalment','原合同占比':'Share of contract',
 '原合同本期 {}，因已签增减项按比例调整为 {}':'Contract amount {1}, adjusted pro rata to {2} for signed variations and deductions','· 已按已签增减项比例调整':'· adjusted pro rata for signed variations and deductions',
 '签约定金':'Deposit on signing','竣工交付':'Handover','现金':'Cash','银行转账':'Bank transfer','刷卡':'Card','电子钱包':'E-wallet','收款':'Receipt','退款':'Refund','银行':'Bank','账户名称':'Account name','账号':'Account no.','转账备注':'Transfer reference','币种':'Currency',
 '项目总额':'Project total','项目当前总额':'Current project total','项目当前应收总额':'Current amount receivable','原合同 {} ＋ 增项 {} － 减项 {}':'Contract {1} + variations {2} − deductions {3}','原合同 {} ＋ 新增工项／材料 {} － 已签减项 {}':'Contract {1} + added works/materials {2} − signed deductions {3}',
 '本单按生成时已确认归期的收款记录显示；并非税务发票或经 MyInvois 验证的电子发票。适用时税务电子发票另行开具。':'This statement shows payments confirmed and assigned at the time it was generated. It is not a tax invoice or a MyInvois-validated e-invoice; a tax e-invoice will be issued separately where applicable.',
 'PDF 下载失败，请刷新后重试。':'PDF download failed. Please refresh and try again.',
 // —— 新增项目 / 减项
 '新增项目确认':'Variation confirmation','新增项目确认单':'Variation form','已签新增项目确认单':'Signed variation form','新增单手写签名':'Variation signature','电子签名确认新增单':'Confirm the variation by e-signature','增项确认':'Variation confirmation',
 '新增工项':'Added works','新增材料':'Added materials','新增工项与材料记录':'Added works & materials','暂无新增工项或材料确认单。':'No variation forms yet.','本次新增金额':'Amount added','增项应付':'Variation due','增项':'Variation','增项 ·':'Variation ·','增项（另行计算）':'Variation (charged separately)','已并入各期的增项':'Variations spread over instalments',
 '第 {} 个增项':'Variation {1}','第{}个增项':'Variation {1}','增项{}':'Variation {1}','增项：{}{}':'Variation: {1}{2}','· 增项':'· variation','· 原合同':'· contract','· 改单':'· change order',
 '本页只显示这一张新增单。签署后计入项目应收，并安排执行。':'This page shows this variation only. Once signed, it is added to the amount receivable and scheduled.','新增单须经客户在专属链接电子签署后才生效。':'A variation takes effect only after the customer signs it electronically via the dedicated link.',
 '待签新增单不计入应收。请从门店提供的专属签署链接核对并确认。':'Unsigned variations are not counted as receivable. Please check and confirm via the dedicated link from the store.','待客户电子签署，尚未计入项目应收。请打开门店提供的专属签署链接确认。':'Awaiting your e-signature; not yet counted as receivable. Please open the dedicated signing link from the store.',
 '我已核对以上工项／材料、数量、单价、金额及付款节点，同意此新增单并以电子签名确认。':'I have checked the works/materials, quantities, unit prices, amounts and payment milestone above, agree to this variation, and confirm by electronic signature.',
 '新增单暂时无法读取，请刷新重试。':'The variation cannot be loaded right now. Please refresh and try again.','正在读取待签新增单…':'Loading variation…','此新增单已撤销，不能签署。':'This variation has been withdrawn and cannot be signed.',
 '材料名称':'Material name','规格':'Specification','小计':'Subtotal','材料合计':'Materials total','材料包（{}项）':'Material bundle ({1} items)',
 '按合同比例并入未付清的各期':'Allocated across unpaid instalments by contract ratio',
 '新增项目质保范围及期限待双方补充确认，不自动沿用其他产品质保':'The warranty scope and period for this variation require separate agreement; other product warranties do not apply automatically.',
 '减项':'Deduction','已签减项':'Signed deductions','减项确认单':'Deduction form','已签减项确认单':'Signed deduction form','原合同减项确认':'Contract deduction confirmation','原合同减项确认单':'Contract deduction form','减项确认单手写签名':'Deduction signature','电子签名确认减项':'Confirm the deduction by e-signature',
 '已签原合同减项（{}项）':'Signed contract deductions ({1})','减项原因：{}':'Reason for deduction: {1}','原因：{}':'Reason: {1}','部分减项':'Partial deduction','部分减项：原项 {}，减少 {}':'Partial deduction: original {1}, reduced by {2}','：本项照常施工，仅减少未做部分。原项金额 {}。':': works on this item continue; only the part not done is deducted. Original amount {1}.',
 '本次减少应收':'Amount receivable reduced by','减少部分原清单价':'List price of the reduced part','{} · 折后减少 {}':'{1} · reduced after discount by {2}','请核对取消项目及折后减款。':'Please check the cancelled items and the amount deducted after discount.',
 '本页只显示这一张减项单。签署后，项目应收相应减少；原合同与已付款记录保留。':'This page shows this deduction only. Once signed, the amount receivable is reduced accordingly; the original contract and payment records are kept.',
 '我已核对取消的原合同项目、原价、折扣比例、实际减款及原因，同意减项并以电子签名确认。':'I have checked the cancelled contract items, original prices, discount rate, actual deduction and reason, agree to the deduction, and confirm by electronic signature.',
 'taken off the latest unpaid contract milestones / 已从原合同最后几期未付款中扣除':'taken off the latest unpaid contract milestones','正在读取减项确认单…':'Loading deduction form…','此减项确认单已撤销，不能签署。':'This deduction form has been withdrawn and cannot be signed.','请使用门店发送的完整减项签署链接。':'Please use the full deduction signing link sent by the store.',
 '签署后，您的付款计划会这样调整':'After signing, your payment plan will change as follows','签署后的付款计划':'Payment plan after signing','签署后项目应收总额':'Amount receivable after signing','签署后':'After signing','原应付':'Originally due','变化':'Change','增加':'Increase','减少':'Decrease','不变':'No change',
 '金额单位：RM。本次{}合计 {}。已付清的期数不变；{}的金额按合同比例分到未付清的各期，各期按整数调整，零头计入最后一期。':'Amounts in RM. This {1} totals {2}. Instalments already paid in full do not change; the {3} amount is spread over the unpaid instalments by contract ratio, rounded to whole ringgit with the remainder in the last instalment.',
 // —— 清单表头
 '工项':'Works','材料':'Materials','数量':'Qty','单价':'Unit price','原价单价':'List unit price','折后单价':'Discounted unit price','原价金额':'List amount','原清单金额':'List amount','原清单 {}':'List {1}','合计':'Total','优惠':'Discount','折扣':'Discount','折':'% of list','赠送':'Free','单独计费':'Charged separately',
 '项':'item(s)','{} 项':'{1} items','{} 项 · {}':'{1} items · {2}','等{}项':'and {1} more','套':'set','面':'side','附件':'Attachment','附件第 {} 页':'Attachment page {1}','第 {} 页':'Page {1}','第 {} 项 · {}':'Item {1} · {2}','（{}项，点击展开）':'({1} items, tap to expand)','（点此折叠 / 展开）':'(tap to collapse / expand)','（原价':'(list price',
 '查看下一项 →':'Next item →','规格见图纸':'See drawings for specification','规格见附件':'See attachment for specification','具体款式待确认':'Style to be confirmed','已作废':'Void','已作废，不再计费':'Void — no longer charged','已撤销':'Withdrawn','已撤销（{}）':'Withdrawn ({1})','暂无可显示清单，请联系门店核对。':'No items to show. Please contact the store.',
 // —— 工程履约
 '工程进度':'Works progress','工程进行中':'Works in progress','施工进度计划':'Construction schedule','执行分组完成':'Work groups completed','已完成执行分组数量':'Work groups completed','进行中':'In progress','进行中 {}/{}':'In progress {1}/{2}','已完成':'Completed','未开始':'Not started','已安排':'Scheduled','待安排':'To be scheduled','暂停':'Paused','等待门店更新':'Awaiting store update','查看门店登记状态':'View store status',
 '以下为门店登记的执行分组状态，付款与验收分别管理。':'Below are the work group statuses recorded by the store; payments and handover are managed separately.','执行分组状态由门店登记，不代表仓库实时库存或自动派工。':'Work group status is recorded by the store and does not reflect live stock or automatic dispatch.',
 '按已完成分组数量展示，不代表工程量或施工时间占比。':'Shown by number of groups completed, not by volume of works or time.','门店尚未生成可显示的执行分组，请联系门店了解安排。':'The store has not set up work groups yet. Please contact the store for the schedule.','正在读取工程进度…':'Loading works progress…',
 '完成全部执行分组后，仍须单独完成竣工验收，质保才开始起算。':'After all work groups are complete, a separate handover inspection is required before the warranty starts.','门店确认的预计计划；每道工序做完会打 ✓。预计完工':'Planned schedule confirmed by the store; each step is ticked ✓ when done. Expected completion',
 // —— 验收质保
 '验收质保':'Handover & warranty','已竣工验收':'Handover completed','竣工验收后起算':'Starts from handover','✓ 竣工验收日期：{}。以下按部件及合同条款查看质保。':'✓ Handover date: {1}. Warranty by component and contract terms is shown below.','尚未确认竣工验收，以下合同约定质保尚未起算。':'Handover has not been confirmed yet; the contractual warranties below have not started.',
 '竣工验收后，按具体产品及部件查看质保范围和期限。':'After handover, view warranty scope and period by product and component.','质保在竣工验收确认后起算，期限未知的部件请联系门店核对。':'Warranties start once handover is confirmed. For components with no stated period, please contact the store.','质保期内':'Under warranty','已届满':'Expired','期限待确认':'Period to be confirmed',
 '质保以双方有效合同及凭证为准。人为损坏、不当使用、擅自改装、正常磨损及合同约定的其他除外事项，依合同处理。':'Warranty is governed by the valid contract and records of both parties. Damage caused by people, misuse, unauthorised alteration, normal wear and other exclusions are handled under the contract.',
 '暂无部件质保明细，请联系门店核对合同。':'No component warranty details yet. Please contact the store.','此项质保范围待确认，请联系HOUZY。':'The warranty scope of this item is to be confirmed. Please contact HOUZY.','依据：{}':'Basis: {1}','至 {}':'until {1}','联系HOUZY补充凭证':'Contact HOUZY to add records','待补充合同凭证':'Contract record to be added','待核对合同第7条':'Contract clause 7 to be checked',
 // —— 身份验证
 '身份验证':'Verification','业主身份验证':'Owner verification','手机号后四位':'Last 4 digits of phone','后四位':'last four digits','4 位验证码':'4-digit code','验证码':'Code','输入验证码':'Enter code','验证并查看':'Verify and view','请输入4位数字。':'Please enter 4 digits.',
 '为保护业主隐私，请输入业主登记手机号的':'To protect the owner\'s privacy, please enter the last four digits of the owner\'s registered phone number','请输入业主登记手机号的':'Please enter the last four digits of the owner\'s registered phone number','请输入门店另外发给你的':'Please enter the code the store sent you separately',
 '，验证后显示定制确认单。':' to view the custom order form.','，验证后显示金额并签署。家人代签请向业主询问。':' to view the amounts and sign. Family members signing on the owner\'s behalf should ask the owner for these digits.',
 '手机号后四位不正确，还可尝试 {} 次。':'The last four digits are incorrect. {1} attempt(s) remaining.','手机号后四位错误次数过多，请 1 小时后再试，或联系门店。':'Too many incorrect attempts. Please try again in 1 hour or contact the store.',
 '手机号验证错误次数过多，链接已锁定。请联系门店重新发送。':'Too many incorrect attempts; the link is locked. Please ask the store to send it again.','手机号验证错误次数过多，链接已锁定。请联系门店重新发送签署链接。':'Too many incorrect attempts; the link is locked. Please ask the store to send a new signing link.',
 '验证码不正确，还可尝试 {} 次。':'The code is incorrect. {1} attempt(s) remaining.','验证码错误次数过多，链接已锁定。请联系门店重新发送。':'Too many incorrect codes; the link is locked. Please ask the store to send it again.','门店还没有登记业主手机号，请联系门店。':'The store has not registered the owner\'s phone number yet. Please contact the store.',
 // —— 签名通用
 '手写签名':'Handwritten signature','业主手写签名':'Owner\'s signature','客户手写签名':'Customer\'s signature','业主签名':'Owner\'s signature','签名确认':'Confirm by signature','签字确认':'Confirm by signature','确认并签名':'Confirm and sign','确认并签字':'Confirm and sign','清除重签':'Clear and sign again','请在下方手写签名：':'Please sign by hand below:',
 '签署姓名':'Name of signatory','签名人姓名':'Name of signatory','签字人姓名':'Name of signatory','填写您的姓名':'Enter your name','签署人：':'Signed by: ','签署人：{}':'Signed by: {1}','签署人：{} · {}':'Signed by: {1} · {2}','签字方：':'Signed by: ','签署时间：{}':'Signed at: {1}','签署凭据：{}':'Signing record: {1}',
 '已签署 · {} · {}':'Signed · {1} · {2}','已由客户电子签署 · {} · {}':'E-signed by customer · {1} · {2}','已于 {} 由 {} {} 签字确认。':'Signed by {2} {3} on {1}.','已于 {} 由 {}（{}）签名确认。':'Signed by {2} ({3}) on {1}.','✓ 业主已于 {} {}确认':'✓ Confirmed by the owner on {1} {2}',
 '与业主的关系':'Relationship to owner','本人':'Owner','（合同业主本人）':'(contract owner)','配偶':'Spouse','父母':'Parent','子女':'Child','其他家人':'Other family member','业主':'Owner',
 '我已核对上方全部内容。':'I have checked all of the above.','请填写姓名、完整手写签名，并勾选确认。':'Please enter your name, sign in full and tick to confirm.','请完整手写签名，并勾选确认。':'Please sign in full and tick to confirm.','请重新手写签名。':'Please sign again.','重新核对会清除尚未提交的签名，继续？':'Re-checking will clear the unsubmitted signature. Continue?','重新核对最新内容':'Re-check the latest version',
 '正在提交签署，请稍候…':'Submitting your signature, please wait…','正在提交，请稍候…':'Submitting, please wait…','签署成功，谢谢！':'Signed successfully. Thank you!','签名成功，谢谢！':'Signed successfully. Thank you!','签字成功，谢谢！':'Signed successfully. Thank you!',
 '签署暂未成功，请重试。':'Signing did not go through. Please try again.','签署暂未成功，请重试或联系门店。':'Signing did not go through. Please try again or contact the store.','签名暂未成功，请重试。':'Signing did not go through. Please try again.','签字暂未成功，请重试。':'Signing did not go through. Please try again.',
 '签署链接无效或已撤销，请联系门店重新提供。':'This signing link is invalid or withdrawn. Please ask the store for a new one.','签名链接无效或已撤销，请联系门店重新提供。':'This signing link is invalid or withdrawn. Please ask the store for a new one.','签字链接无效或已撤销，请联系门店重新发送。':'This signing link is invalid or withdrawn. Please ask the store to send it again.',
 '此签署链接已作废，请联系门店重新发送。':'This signing link is no longer valid. Please ask the store to send it again.','此链接已撤销，请联系门店重新发送。':'This link has been withdrawn. Please ask the store to send it again.',
 '请使用门店发送的完整签署链接。':'Please use the full signing link sent by the store.','请使用门店发送的完整签名链接。':'Please use the full signing link sent by the store.','请使用门店发送的完整签字链接。':'Please use the full signing link sent by the store.',
 '文件加载失败，请刷新页面重新验证。':'The file failed to load. Please refresh and verify again.','文件校验失败。请联系门店。':'The file failed verification. Please contact the store.','文件校验失败，不能签名。请联系门店。':'The file failed verification and cannot be signed. Please contact the store.','附件加载失败，请刷新页面重新验证。':'An attachment failed to load. Please refresh and verify again.','附件校验失败，不能签字。请联系门店。':'An attachment failed verification and cannot be signed. Please contact the store.',
 '网络不稳定，请刷新页面重试。':'The connection is unstable. Please refresh and try again.','网络组件未加载，请刷新重试。':'A network component did not load. Please refresh and try again.','正在读取文件…':'Loading file…','打印／保存PDF':'Print / save PDF','打印／保存已签确认单':'Print / save the signed form','关闭':'Close','查看人：':'Viewer: ',
 // —— 定制确认（业主）
 '定制下单确认':'Custom order confirmation','定制确认单':'Custom order form','请核对定制内容并签名。':'Please check the custom order and sign.','请核对后签名确认。':'Please check and confirm by signature.','门店会按此确认单下单。':'The store will place the order according to this form.',
 '验证业主手机号后显示清单和图纸。可由业主本人或家人签名，签名后门店才会下单。':'The list and drawings are shown after verifying the owner\'s phone number. The owner or a family member may sign; the store places the order only after signing.',
 '我已核对上方清单和图纸，确认规格、颜色、尺寸和数量无误，同意门店按此下单。如由家人代签，我已获业主同意。':'I have checked the list and drawings above and confirm the specifications, colours, sizes and quantities are correct, and agree that the store places the order accordingly. If signing on the owner\'s behalf, I have the owner\'s consent.',
 '业主已签名确认（{}份）':'Signed by the owner ({1})','业主确认时的图纸':'Drawings as confirmed by the owner','图纸':'Drawings','定稿图纸':'Final drawings','图纸第 {} 页':'Drawing page {1}',
 // —— 师傅 / 厂家核对签字
 '核对签字':'Check & sign','工厂 / 负责人核对签字':'Factory / person in charge sign-off','所属工厂 / 单位':'Factory / company','工厂单号（选填）':'Factory order no. (optional)','工厂联系人电话（选填）':'Factory contact phone (optional)','联系电话（选填）':'Contact phone (optional)','· 工厂单号 {}':'· factory order no. {1}','· 电话 {}':'· phone {1}',
 '核对清单（{}项）':'Checklist ({1} items)','确认清单（{}项）':'Confirmation list ({1} items)','工厂确认下单内容':'Factory confirms order details','到货验收':'Delivery check','安装完工确认':'Installation completion','施工排期确认':'Schedule confirmation','问题处理确认':'Issue resolution','问题：{}':'Issue: {1}',
 '以下是业主签名确认时的图纸和签名，请按此生产。':'Below are the drawings and signature as confirmed by the owner. Please produce accordingly.','输入门店另外发给你的 4 位验证码后显示清单和附件。签字后门店会收到记录。':'Enter the 4-digit code the store sent you separately to view the list and attachments. The store receives a record once you sign.',
 '我已逐项核对上方清单、业主确认的图纸和附件，确认名称、规格、颜色、尺寸和数量无误，按此生产 / 备货。':'I have checked each item above, the owner-confirmed drawings and attachments, and confirm the names, specifications, colours, sizes and quantities are correct. We will produce / prepare stock accordingly.',
 '我已逐项清点上方货品，数量和外观与清单一致；如有缺件、破损，已在备注写明。':'I have counted each item above; quantities and condition match the list. Any missing or damaged items are noted in the remarks.',
 '上方各项已按图纸安装完成；如有遗留问题，已在备注写明。':'All items above have been installed according to the drawings; any outstanding issues are noted in the remarks.','上方施工项按我填写的日期安排开工；如有变动会提前通知门店。':'The works above will start on the date I entered; the store will be notified in advance of any change.',
 '上方问题已按说明处理完成；如仍有遗留，已在备注写明。':'The issue above has been resolved as described; anything outstanding is noted in the remarks.','备注（选填）':'Remarks (optional)','备注（选填，如需改动请写明）':'Remarks (optional — please note any changes)','备注（如有缺件、破损请写明）':'Remarks (note any missing or damaged items)','备注（如有遗留问题请写明）':'Remarks (note any outstanding issues)',
 '备注（处理结果或遗留问题）':'Remarks (result or outstanding issues)','备注（人手安排、需要业主配合的事项等）':'Remarks (crew arrangements, anything needed from the owner, etc.)','计划开工日期（必填）':'Planned start date (required)','计划完工日期（选填）':'Planned completion date (optional)','预计出货日期（必填）':'Expected dispatch date (required)',
 '请填写计划开工日期。':'Please enter the planned start date.','请填写预计出货日期。':'Please enter the expected dispatch date.','完工日期不能早于开工日期。':'The completion date cannot be earlier than the start date.','计划开工 {}{}{}':'Planned start {1}{2}{3}','预计出货 {}{}{}':'Expected dispatch {1}{2}{3}',
 '请填写姓名、工厂 / 单位，完整手写签名，并勾选确认。':'Please enter your name and factory / company, sign in full and tick to confirm.','请逐项核对后签字。':'Please check each item, then sign.','门店已收到记录。':'The store has received the record.','签纸质确认单':'Paper confirmation form','业主签字的纸质确认单':'Paper form signed by the owner','门店已收到纸质确认单，正在审核。':'The store has received the paper form and is reviewing it.','改单内容：':'Change order details: ','门店说明：':'Store note: ',
 // —— 看图
 '施工图纸':'Design drawings','施工图':'Construction drawing','效果图':'Render','施工师傅 / 厂家看图':'Drawings for installers / factories','刷新图纸':'Refresh drawings','正在读取图纸…':'Loading drawings…','门店还没上传图纸。':'The store has not uploaded any drawings yet.','按最新版图纸施工。':'Please work from the latest drawings.',
 '图纸以门店最新上传为准；看到有疑问请先问门店再动工。':'The latest upload from the store prevails; if anything is unclear, please ask the store before starting work.','门店改图后，这里会自动换成最新版。请收藏这个链接，施工期间随时打开看。':'When the store revises a drawing, the latest version appears here automatically. Please bookmark this link for use throughout the works.',
 '{} · {} · 第{}版':'{1} · {2} · version {3}','第 {} 版 · {} 更新{}':'Version {1} · updated {2}{3}','· 点开看大图':'· tap to enlarge','看图链接无效，请联系门店重新发送。':'This drawings link is invalid. Please ask the store to send it again.','请使用门店发送的完整看图链接。':'Please use the full drawings link sent by the store.',
 '这个看图链接已停用，请联系门店。':'This drawings link has been disabled. Please contact the store.','这个项目已竣工验收，看图链接已关闭。如还需要图纸，请联系门店。':'This project has been handed over and the drawings link is closed. Please contact the store if you still need the drawings.',
 '我的设计效果图（{}）':'My design renders ({1})','门店上传的最新版，改图后会自动更新。点图片看大图。':'The latest version uploaded by the store, updated automatically after revisions. Tap an image to enlarge.',
 // —— 杂项状态
 '{}，到期日 {}':'{1}, due {2}','签约折后比例':'Discount rate at signing','施工工艺缺陷责任':'Workmanship defects','铺贴施工缺陷责任':'Tiling workmanship defects','水电隐蔽验收':'Concealed plumbing & electrical inspection','泥水瓷砖验收':'Masonry & tiling inspection',
 '柜体、板材、门板及五金':'Carcass, boards, doors & hardware','门板':'Doors','五金':'Hardware','天花':'Ceiling','电气':'Electrical','油漆':'Painting','门窗玻璃':'Windows, doors & glass','全屋定制':'Built-in carpentry','保护清洁':'Protection & cleaning',
 '已确认':'Confirmed','待门店确认':'Awaiting store confirmation','付款确认单':'Payment confirmation','尚欠合计 Outstanding':'Outstanding','合同价未识别，请手工核对':'Contract price not recognised','赠品及设计':'Gifts & design','全屋设计服务':'Full home design service','年':'yr',
  // 客户整装页补充（12-01）
  '{} · 原合同 {} 期':'{1} · Contract: {2} instalments','本期应付 {}':'Due this instalment {1}','本期已付 {}':'Paid this instalment {1}','本期还差 {}':'Remaining this instalment {1}',
  'Download PDF / 下载本期付款单':'Download PDF','Download PDF / 下载本增项付款单':'Download PDF','已与门店同步':'Synced with store','每30分钟自动更新':'updates every 30 minutes',
  '质保待核对':'Warranty to be confirmed','由报价转入，按签署合同核对':'From quotation; per the signed contract','全屋':'Whole home','竣工验收后起算':'Starts after completion acceptance',
 };
 const PAT=[];
 for(const k of Object.keys(T))if(k.includes('{}')){
  const re=new RegExp('^'+k.split('{}').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('([\\s\\S]*?)')+'$');PAT.push([re,T[k],k.replace(/\{\}/g,'').length]);
 }
 PAT.sort((a,b)=>b[2]-a[2]); // 固定字多的句式先匹配，避免「{} 期」抢走「第 {} 期」
 // 数据（清单项目名、付款节点名）：先查本表，再用报价器词表（quote-v2-i18n.js，页面有加载时），再取括号里的英文
 const CJK=/[\u3400-\u9fff]/;
 const piece=v=>{const t=String(v).trim();if(!t||!CJK.test(t))return null;if(T[t]!=null&&!t.includes('{}'))return T[t];
  const Q=window.HOUZY_QUOTE_I18N;if(Q){const y=Q.translateLoose?.(t);if(y&&!CJK.test(y))return y;const x=Q.translate(t);if(x&&!CJK.test(x))return x;}
  const paren=t.match(/[（(]([^（）()]*[A-Za-z][^（）()]*)[）)]/);if(paren){const e=paren[1].replace(/[\u3400-\u9fff]+/g,' ').replace(/\s+/g,' ').trim();if(e)return e;}
  return null;};
 const fill=v=>T[v.trim()]&&!v.includes('{}')?T[v.trim()]:(piece(v)??(CJK.test(v)&&v.trim()!==v0?tr(v.trim()):null)??v);
 let v0=null;
 const tr=s=>{
  v0=s;if(T[s]!=null&&!s.includes('{}'))return T[s];
  for(const [re,en] of PAT){const m=s.match(re);if(m)return en.replace(/\{(\d)\}/g,(_,i)=>fill(m[+i]??''));}
  // 「A · B」「标签：值」逐段翻
  if(/ · |：/.test(s)){let hit=false;const out=s.split(/( · |：)/).map(x=>{if(x===' · ')return x;if(x==='：')return ': ';const y=CJK.test(x)?(T[x.trim()]??(PAT.some(([re])=>re.test(x.trim()))?tr(x.trim()):piece(x))):null;if(y!=null){hit=true;return x.replace(x.trim(),y);}return x;}).join('');return hit?out:null;}
  return piece(s);
 };
 const HAN=/[一-鿿]/;
 // 页面 <html data-default-lang="en"> 时，客户没选过语言就默认英文
 const q=new URLSearchParams(location.search).get('lang'),saved=localStorage.getItem(KEY);
 let lang=q==='en'||q==='zh'?q:saved==='en'||saved==='zh'?saved:(document.documentElement.dataset.defaultLang==='en'?'en':'zh');
 const params=new URLSearchParams(location.search),page=location.pathname.split('/').pop();
 const scopes={
  'quote-share.html':['quote','s','t'],
  'renovation-sign.html':['addition','addition','sign'],
  'renovation-deduction-sign.html':['deduction','deduction','sign'],
  'renovation-contract-sign.html':['contract','contract','sign'],
  'renovation-custom-sign.html':['custom','confirmation','sign'],
  'renovation-party-sign.html':['party','signoff','sign'],
  'renovation-design.html':['design','share','t'],
 };
 const spec=scopes[page],context=page==='renovation-customer.html'
  ?{scope:'project',id:'',token:location.hash.slice(1)}
  :spec?{scope:spec[0],id:params.get(spec[1]),token:params.get(spec[2])}:null;
 const remote=new Map(),waiting=new Map(),writing=new WeakMap(),id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 let flushTimer=0,remoteBusy=false;
 const canAsk=context&&id.test(context.token||'')&&(context.scope==='project'||id.test(context.id||''));
 function askAI(source,node,attr=null){
  if(!canAsk||source.length<2||source.length>180||/[\w.+-]+@[\w.-]+|\d{7,}/.test(source))return;
  if(!waiting.has(source))waiting.set(source,new Set());waiting.get(source).add({node,attr});
  if(!flushTimer)flushTimer=setTimeout(flushAI,180);
 }
 async function flushAI(){
  flushTimer=0;if(remoteBusy||lang!=='en'||!waiting.size)return;
  const batch=[];let size=0;
  for(const source of waiting.keys()){if(batch.length>=20||size+source.length>1800)break;batch.push(source);size+=source.length;}
  if(!batch.length)return;
  const nodes=new Map(batch.map(source=>[source,waiting.get(source)]));batch.forEach(source=>waiting.delete(source));remoteBusy=true;
  try{
   const res=await fetch('https://csabbxiijzghooppayae.supabase.co/functions/v1/client-translate',{
    method:'POST',headers:{'Content-Type':'application/json','apikey':'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH'},
    body:JSON.stringify({...context,texts:batch})});
   if(!res.ok)throw new Error('AI translation unavailable');
   const data=await res.json();
   for(const source of batch){const english=data.translations?.[source];if(typeof english!=='string'||!english.trim()||CJK.test(english))continue;
    remote.set(source,english);if(lang!=='en')continue;
    for(const task of nodes.get(source)||[]){const {node,attr}=task;if(!node.isConnected)continue;
     if(attr){const original=node.getAttribute('data-zh-'+attr);if(original?.trim()!==source)continue;writing.set(node,(writing.get(node)||0)+1);node.setAttribute(attr,english);}
     else if(orig.get(node)?.trim()===source){writing.set(node,(writing.get(node)||0)+1);node.nodeValue=orig.get(node).replace(source,english);}
    }
   }
  }catch{}finally{remoteBusy=false;if(waiting.size&&lang==='en')flushTimer=setTimeout(flushAI,500);}
 }
 const orig=new WeakMap(),attrs=['placeholder','title','aria-label','alt'];
 function text(n){
  if(!orig.has(n)){if(!HAN.test(n.nodeValue))return;orig.set(n,n.nodeValue);}
  const o=orig.get(n);
  if(lang==='zh'){if(n.nodeValue!==o)n.nodeValue=o;return;}
  const t=o.trim(),en=t&&tr(t),translated=en&&!CJK.test(en)?en:remote.get(t);
  if(translated){const v=o.replace(t,translated);if(n.nodeValue!==v)n.nodeValue=v;}
  else if(t)askAI(t,n);
 }
 function el(e){
  for(const a of attrs){const v=e.getAttribute(a);if(v==null)continue;const k='data-zh-'+a;
   if(!e.hasAttribute(k)){if(!HAN.test(v))continue;e.setAttribute(k,v);}
   const o=e.getAttribute(k),t=o.trim(),en=lang==='en'?tr(t):null,translated=en&&!CJK.test(en)?en:remote.get(t),want=lang==='en'?(translated??o):o;
   if(lang==='en'&&!translated&&t)askAI(t,e,a);if(v!==want)e.setAttribute(a,want);}
 }
 function walk(root){
  if(root.nodeType===3){if(!skip(root.parentNode))text(root);return;}
  if(root.nodeType!==1||skip(root))return;
  el(root);const w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:n=>skip(n.nodeType===1?n:n.parentNode)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  for(let n=w.nextNode();n;n=w.nextNode())n.nodeType===3?text(n):el(n);
 }
 const skip=e=>!e||e.nodeType!==1?false:(/^(SCRIPT|STYLE|TEXTAREA|CANVAS)$/.test(e.tagName)||e.isContentEditable||!!e.closest?.('[data-no-i18n]'));
 let titleZh=null;
 function apply(){
  document.documentElement.lang=lang==='en'?'en':'zh-CN';
  if(page!=='quote-share.html'){if(titleZh==null)titleZh=document.title;document.title=lang==='en'?(tr(titleZh)??titleZh):titleZh;}
  walk(document.body);btn.textContent=lang==='en'?'中文':'EN';btn.setAttribute('aria-label',lang==='en'?'切换到中文':'Switch to English');
  document.querySelectorAll('[data-client-lang]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.clientLang===lang)));
  // 签署页切到英文时说明：英文是机器翻译，签署以中文为准
  if(/-sign\.html$/.test(page)){let note=document.getElementById('ai-lang-note');
   if(lang==='en'&&!note){note=document.createElement('div');note.id='ai-lang-note';note.setAttribute('data-no-i18n','');note.setAttribute('role','note');
    note.style.cssText='position:sticky;top:0;z-index:9998;background:#fff7e6;color:#7a4b00;border-bottom:1px solid #f0d49a;padding:8px 14px;font:13px/1.45 Inter,system-ui,sans-serif;text-align:center';
    note.textContent='The English on this page is a machine translation for reference only. The Chinese version is the binding text of what you sign. 英文为机器翻译，仅供参考；签署内容以中文为准。';
    document.body.prepend(note);}
   if(note)note.hidden=lang!=='en';}
  obs.takeRecords();
 }
 const obs=new MutationObserver(rs=>{for(const r of rs){if(r.type==='characterData'){if(writing.get(r.target)){writing.set(r.target,writing.get(r.target)-1);continue;}orig.delete(r.target);text(r.target);}else if(r.type==='attributes'){const e=r.target;if(writing.get(e)){writing.set(e,writing.get(e)-1);continue;}e.removeAttribute('data-zh-'+r.attributeName);el(e);}else r.addedNodes.forEach(walk);}obs.takeRecords();});
 const btn=document.createElement('button');btn.type='button';btn.setAttribute('data-no-i18n','');btn.className='client-lang-toggle';
 btn.style.cssText='position:fixed;left:12px;bottom:12px;z-index:9999;padding:6px 12px;border-radius:999px;border:1px solid rgba(21,57,39,.25);background:#fff;color:#153927;font:600 13px/1 Inter,system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.12);cursor:pointer';
 const setLang=next=>{if(next!=='en'&&next!=='zh')return;lang=next;localStorage.setItem(KEY,lang);apply();if(lang==='en'&&waiting.size&&!flushTimer)flushTimer=setTimeout(flushAI,180);};
 btn.addEventListener('click',()=>setLang(lang==='en'?'zh':'en'));
 const oa=window.alert.bind(window),oc=window.confirm.bind(window);
 window.alert=m=>oa(lang==='en'?(tr(String(m).trim())??m):m);window.confirm=m=>oc(lang==='en'?(tr(String(m).trim())??m):m);
 function start(){const controls=document.querySelector('[data-client-lang-controls]');if(controls)controls.querySelectorAll('[data-client-lang]').forEach(button=>button.addEventListener('click',()=>setLang(button.dataset.clientLang)));else document.body.append(btn);obs.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attrs});apply();}
 // 页面脚本改 characterData 时，原文以最新中文为准（上面 orig.delete 后重新记录）
 window.HouzyClientLang={tr,setLang,get lang(){return lang;}};
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start):start();
})();
