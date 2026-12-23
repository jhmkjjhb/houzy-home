'use strict';
// 店员后台补充翻译（2026-11-30）：简体原文 → [繁體, English, Bahasa Melayu, ไทย]。繁体由 OpenCC s2t 自动转换。
// STAFF_PHRASE_EXTRA：整句完全一致才替换；STAFF_PHRASE_PATTERNS：带 {} 的句式，{} 是数字/名字等数据，按位置填进译文的 {1}{2}…
window.STAFF_PHRASE_EXTRA = {
"(已删除设计师)": [
"(已刪除設計師)",
"(deleted designer)",
"(pereka dipadam)",
"(นักออกแบบที่ถูกลบ)"
],
"(开单按门店筛选;留空=全部门店通用)": [
"(開單按門店篩選;留空=全部門店通用)",
"(filtered by store when creating orders; blank = all stores)",
"(ditapis ikut kedai semasa buka pesanan; kosong = semua kedai)",
"(กรองตามสาขาตอนเปิดบิล; เว้นว่าง = ใช้ได้ทุกสาขา)"
],
"(未命名)": [
"(未命名)",
"(unnamed)",
"(tanpa nama)",
"(ไม่มีชื่อ)"
],
"(用于月底一次性对账盖章)": [
"(用於月底一次性對賬蓋章)",
"(for the month-end statement and stamp)",
"(untuk penyata dan cop hujung bulan)",
"(สำหรับกระทบยอดและประทับตราสิ้นเดือน)"
],
"1. 只改最右边「建议零售价(改这里)」一列,留空则不动。": [
"1. 只改最右邊「建議零售價(改這裏)」一列,留空則不動。",
"1. Only edit the right-most column \"Suggested retail price (edit here)\"; blank cells are left unchanged.",
"1. Ubah lajur paling kanan \"Harga runcit dicadangkan (ubah di sini)\" sahaja; sel kosong tidak diubah.",
"1. แก้เฉพาะคอลัมน์ขวาสุด \"ราคาขายแนะนำ (แก้ตรงนี้)\" ช่องว่างจะไม่เปลี่ยน"
],
"2. SKU 必须匹配系统里已有的;系统里没有的:那一行跳过,不会建新产品。": [
"2. SKU 必須匹配系統裏已有的;系統裏沒有的:那一行跳過,不會建新產品。",
"2. SKUs must match existing ones; rows with unknown SKUs are skipped and no new product is created.",
"2. SKU mesti sepadan dengan yang sedia ada; baris SKU tidak dikenali dilangkau, tiada produk baharu dicipta.",
"2. SKU ต้องตรงกับที่มีในระบบ แถวที่ไม่มีจะถูกข้ามและไม่สร้างสินค้าใหม่"
],
"3 期付款模式需「店长」及以上权限创建，已为你切回 2 期。": [
"3 期付款模式需「店長」及以上權限創建，已爲你切回 2 期。",
"A 3-instalment plan needs Store Manager or above; switched back to 2 instalments.",
"Pelan 3 ansuran memerlukan Pengurus Kedai ke atas; ditukar semula kepada 2 ansuran.",
"การแบ่งจ่าย 3 งวดต้องเป็นผู้จัดการสาขาขึ้นไป เปลี่ยนกลับเป็น 2 งวดแล้ว"
],
"3. 上传后,有填值的 SKU 会立刻更新零售价;留空的 SKU 保持原价。": [
"3. 上傳後,有填值的 SKU 會立刻更新零售價;留空的 SKU 保持原價。",
"3. After upload, filled SKUs update their retail price immediately; blank ones keep the current price.",
"3. Selepas muat naik, SKU yang diisi dikemas kini serta-merta; yang kosong kekal harga asal.",
"3. หลังอัปโหลด SKU ที่กรอกจะอัปเดตราคาทันที ที่เว้นว่างคงราคาเดิม"
],
"== 说明 ==": [
"== 說明 ==",
"== Instructions ==",
"== Panduan ==",
"== คำอธิบาย =="
],
"HOUZY HOME 设计师返点对账单": [
"HOUZY HOME 設計師返點對賬單",
"HOUZY HOME Designer Rebate Statement",
"Penyata Rebat Pereka HOUZY HOME",
"ใบกระทบยอดเงินคืนนักออกแบบ HOUZY HOME"
],
"HitPay 安全付款": [
"HitPay 安全付款",
"HitPay secure payment",
"Pembayaran selamat HitPay",
"ชำระเงินอย่างปลอดภัยผ่าน HitPay"
],
"HitPay 收到一笔金额不符的付款，未计入收款。请店长到 HitPay 后台核对，详情见订单日志。": [
"HitPay 收到一筆金額不符的付款，未計入收款。請店長到 HitPay 後臺覈對，詳情見訂單日誌。",
"HitPay received a payment with a mismatched amount; it was not recorded. Store manager, please check in HitPay — see the order log for details.",
"HitPay menerima bayaran dengan jumlah tidak sepadan; tidak direkodkan. Pengurus kedai sila semak di HitPay — butiran dalam log pesanan.",
"HitPay ได้รับยอดชำระที่ไม่ตรง จึงยังไม่บันทึก ผู้จัดการสาขากรุณาตรวจใน HitPay ดูรายละเอียดในบันทึกคำสั่งซื้อ"
],
"LED灯": [
"LED燈",
"LED light",
"Lampu LED",
"ไฟ LED"
],
"SST 税务总结（默认近 12 个月）": [
"SST 稅務總結（默認近 12 個月）",
"SST summary (last 12 months by default)",
"Ringkasan SST (12 bulan lepas secara lalai)",
"สรุป SST (ค่าเริ่มต้น 12 เดือนล่าสุด)"
],
"· 其中未结算": [
"· 其中未結算",
"· of which unsettled",
"· daripadanya belum selesai",
"· ในนั้นยังไม่ชำระ"
],
"· 当前筛选": [
"· 當前篩選",
"· current filter",
"· tapisan semasa",
"· ตัวกรองปัจจุบัน"
],
"· 普通销售订单统计": [
"· 普通銷售訂單統計",
"· sales orders only",
"· pesanan jualan sahaja",
"· เฉพาะคำสั่งขายทั่วไป"
],
"— 无 —": [
"— 無 —",
"— none —",
"— tiada —",
"— ไม่มี —"
],
"↺ 重建账号": [
"↺ 重建賬號",
"↺ Rebuild account",
"↺ Bina semula akaun",
"↺ สร้างบัญชีใหม่"
],
"○ 停用": [
"○ 停用",
"○ Disabled",
"○ Dinyahaktif",
"○ ปิดใช้งาน"
],
"● 启用": [
"● 啓用",
"● Enabled",
"● Aktif",
"● เปิดใช้งาน"
],
"⚠ 代厂家发货将记入 ⚠ 管理代行 日志，不可撤销。确认继续？": [
"⚠ 代廠家發貨將記入 ⚠ 管理代行 日誌，不可撤銷。確認繼續？",
"⚠ Dispatching on behalf of the factory is logged as ⚠ Admin override and cannot be undone. Continue?",
"⚠ Menghantar bagi pihak kilang direkod sebagai ⚠ Tindakan pentadbir dan tidak boleh dibatalkan. Teruskan?",
"⚠ การจัดส่งแทนโรงงานจะบันทึกเป็น ⚠ ผู้ดูแลทำแทน และยกเลิกไม่ได้ ดำเนินการต่อ?"
],
"⚠ 以下商品仓库无货，不能走仓库，请改厂家直发": [
"⚠ 以下商品倉庫無貨，不能走倉庫，請改廠家直髮",
"⚠ These items are out of stock in the warehouse; please ship direct from the factory",
"⚠ Item ini tiada stok di gudang; sila hantar terus dari kilang",
"⚠ สินค้าต่อไปนี้ไม่มีในคลัง กรุณาให้โรงงานส่งตรง"
],
"⚠ 未定价": [
"⚠ 未定價",
"⚠ No price",
"⚠ Tiada harga",
"⚠ ยังไม่ตั้งราคา"
],
"⚠️ 此申请未关联账号（注册时邮箱已存在或创建失败）": [
"⚠️ 此申請未關聯賬號（註冊時郵箱已存在或創建失敗）",
"⚠️ This application has no linked account (email already existed or account creation failed)",
"⚠️ Permohonan ini tiada akaun dipautkan (e-mel sudah wujud atau gagal dicipta)",
"⚠️ คำขอนี้ไม่มีบัญชีผูกไว้ (อีเมลมีอยู่แล้วหรือสร้างไม่สำเร็จ)"
],
"✅ 审批记录已更新。": [
"✅ 審批記錄已更新。",
"✅ Approval record updated.",
"✅ Rekod kelulusan dikemas kini.",
"✅ อัปเดตบันทึกการอนุมัติแล้ว"
],
"✅ 审批记录已更新，但创建用户档案失败！": [
"✅ 審批記錄已更新，但創建用戶檔案失敗！",
"✅ Approval record updated, but creating the user profile failed!",
"✅ Rekod kelulusan dikemas kini, tetapi profil pengguna gagal dicipta!",
"✅ อัปเดตการอนุมัติแล้ว แต่สร้างโปรไฟล์ผู้ใช้ไม่สำเร็จ!"
],
"✅ 已代该厂家发货": [
"✅ 已代該廠家發貨",
"✅ Dispatched on behalf of the factory",
"✅ Dihantar bagi pihak kilang",
"✅ จัดส่งแทนโรงงานแล้ว"
],
"✅ 已代该厂家标记": [
"✅ 已代該廠家標記",
"✅ Marked on behalf of the factory",
"✅ Ditanda bagi pihak kilang",
"✅ ทำเครื่องหมายแทนโรงงานแล้ว"
],
"✅ 已批准！": [
"✅ 已批准！",
"✅ Approved!",
"✅ Diluluskan!",
"✅ อนุมัติแล้ว!"
],
"✅ 已核对，该笔现金已计入收款": [
"✅ 已覈對，該筆現金已計入收款",
"✅ Verified — this cash payment is now recorded",
"✅ Disahkan — bayaran tunai ini kini direkodkan",
"✅ ตรวจแล้ว เงินสดรายการนี้บันทึกเป็นรายรับแล้ว"
],
"✓ 已更新": [
"✓ 已更新",
"✓ Updated",
"✓ Dikemas kini",
"✓ อัปเดตแล้ว"
],
"✓ 批量标记已结算(当前筛选的未结算)": [
"✓ 批量標記已結算(當前篩選的未結算)",
"✓ Mark all as settled (unsettled in current filter)",
"✓ Tanda semua selesai (yang belum selesai dalam tapisan)",
"✓ ทำเครื่องหมายชำระแล้วทั้งหมด (ที่ยังไม่ชำระในตัวกรอง)"
],
"✓ 通过": [
"✓ 通過",
"✓ Approve",
"✓ Lulus",
"✓ อนุมัติ"
],
"✗ 拒绝": [
"✗ 拒絕",
"✗ Reject",
"✗ Tolak",
"✗ ปฏิเสธ"
],
"「已付款」由收款驱动：请到下方「付款进度」逐期确认收款（现金需店长「核对确认」），": [
"「已付款」由收款驅動：請到下方「付款進度」逐期確認收款（現金需店長「覈對確認」），",
"\"Paid\" is driven by payments: confirm each instalment under \"Payment progress\" below (cash needs store manager verification), ",
"\"Dibayar\" bergantung pada bayaran: sahkan setiap ansuran di \"Kemajuan bayaran\" di bawah (tunai perlu pengesahan pengurus kedai), ",
"\"ชำระแล้ว\" ขึ้นกับการรับเงิน: ยืนยันรับเงินแต่ละงวดใน \"ความคืบหน้าการชำระ\" ด้านล่าง (เงินสดต้องให้ผู้จัดการสาขาตรวจ) "
],
"上传价表 (Excel)": [
"上傳價表 (Excel)",
"Upload price list (Excel)",
"Muat naik senarai harga (Excel)",
"อัปโหลดตารางราคา (Excel)"
],
"上传失败": [
"上傳失敗",
"Upload failed",
"Muat naik gagal",
"อัปโหลดไม่สำเร็จ"
],
"下载现有价表 (Excel)": [
"下載現有價表 (Excel)",
"Download current price list (Excel)",
"Muat turun senarai harga semasa (Excel)",
"ดาวน์โหลดตารางราคาปัจจุบัน (Excel)"
],
"不含税单总额": [
"不含稅單總額",
"Total of non-SST orders",
"Jumlah pesanan tanpa SST",
"ยอดรวมบิลไม่รวมภาษี"
],
"不含税单数": [
"不含稅單數",
"Non-SST orders",
"Pesanan tanpa SST",
"จำนวนบิลไม่รวมภาษี"
],
"不含税总额(MYR)": [
"不含稅總額(MYR)",
"Total excl. SST (MYR)",
"Jumlah tanpa SST (MYR)",
"ยอดรวมไม่รวมภาษี (MYR)"
],
"不符合要求": [
"不符合要求",
"Does not meet requirements",
"Tidak memenuhi syarat",
"ไม่ตรงตามข้อกำหนด"
],
"专业供应产品类型（可多选）": [
"專業供應產品類型（可多選）",
"Product types supplied (multiple allowed)",
"Jenis produk dibekalkan (boleh pilih banyak)",
"ประเภทสินค้าที่จัดหา (เลือกได้หลายรายการ)"
],
"个 SKU": [
"個 SKU",
"SKUs",
"SKU",
"SKU"
],
"个 SKU,已定价": [
"個 SKU,已定價",
"SKUs, priced",
"SKU, berharga",
"SKU, ตั้งราคาแล้ว"
],
"个 · 未定价": [
"個 · 未定價",
"· unpriced",
"· tiada harga",
"· ยังไม่ตั้งราคา"
],
"之后新建": [
"之後新建",
"created afterwards",
"dicipta selepas ini",
"ที่สร้างหลังจากนี้"
],
"书柜": [
"書櫃",
"Bookcase",
"Rak buku",
"ตู้หนังสือ"
],
"乳胶漆": [
"乳膠漆",
"Emulsion paint",
"Cat emulsi",
"สีน้ำอะคริลิก"
],
"产品名称": [
"產品名稱",
"Product name",
"Nama produk",
"ชื่อสินค้า"
],
"产品档案匹配不到": [
"產品檔案匹配不到",
"No matching product record",
"Tiada rekod produk sepadan",
"ไม่พบข้อมูลสินค้าที่ตรงกัน"
],
"产品编号": [
"產品編號",
"Product code",
"Kod produk",
"รหัสสินค้า"
],
"仅停用": [
"僅停用",
"Disabled only",
"Dinyahaktif sahaja",
"เฉพาะที่ปิดใช้งาน"
],
"仅区域经理及以上（L3+）可修改。": [
"僅區域經理及以上（L3+）可修改。",
"Only regional managers and above (L3+) can edit.",
"Hanya pengurus wilayah ke atas (L3+) boleh mengubah.",
"แก้ไขได้เฉพาะผู้จัดการภูมิภาคขึ้นไป (L3+)"
],
"仅启用": [
"僅啓用",
"Enabled only",
"Aktif sahaja",
"เฉพาะที่เปิดใช้งาน"
],
"付款组件加载失败，请点击下方链接打开安全付款页面。": [
"付款組件加載失敗，請點擊下方鏈接打開安全付款頁面。",
"The payment component failed to load. Please use the link below to open the secure payment page.",
"Komponen pembayaran gagal dimuatkan. Sila guna pautan di bawah untuk membuka halaman pembayaran selamat.",
"โหลดส่วนชำระเงินไม่สำเร็จ กรุณากดลิงก์ด้านล่างเพื่อเปิดหน้าชำระเงินที่ปลอดภัย"
],
"代厂家点\"生产完成\"": [
"代廠家點\"生產完成\"",
"Mark \"Production complete\" for the factory",
"Tanda \"Pengeluaran selesai\" bagi kilang",
"กด \"ผลิตเสร็จ\" แทนโรงงาน"
],
"代码": [
"代碼",
"Code",
"Kod",
"รหัส"
],
"代行失败": [
"代行失敗",
"Override failed",
"Tindakan bagi pihak gagal",
"ทำแทนไม่สำเร็จ"
],
"代该厂家发货": [
"代該廠家發貨",
"Dispatch for this factory",
"Hantar bagi kilang ini",
"จัดส่งแทนโรงงานนี้"
],
"以上": [
"以上",
"and above",
"ke atas",
"ขึ้นไป"
],
"件生产完成（已记 ⚠ 管理代行 日志）": [
"件生產完成（已記 ⚠ 管理代行 日誌）",
"items marked production complete (logged as ⚠ Admin override)",
"item ditanda pengeluaran selesai (direkod sebagai ⚠ Tindakan pentadbir)",
"ชิ้น ผลิตเสร็จ (บันทึกเป็น ⚠ ผู้ดูแลทำแทน)"
],
"件（已记 ⚠ 管理代行 日志）": [
"件（已記 ⚠ 管理代行 日誌）",
"items (logged as ⚠ Admin override)",
"item (direkod sebagai ⚠ Tindakan pentadbir)",
"ชิ้น (บันทึกเป็น ⚠ ผู้ดูแลทำแทน)"
],
"价格": [
"價格",
"Price",
"Harga",
"ราคา"
],
"位设计师 · 启用": [
"位設計師 · 啓用",
"designers · enabled",
"pereka · aktif",
"นักออกแบบ · เปิดใช้งาน"
],
"供应商名称 *": [
"供應商名稱 *",
"Supplier name *",
"Nama pembekal *",
"ชื่อผู้จำหน่าย *"
],
"供应商名称:": [
"供應商名稱:",
"Supplier name:",
"Nama pembekal:",
"ชื่อผู้จำหน่าย:"
],
"供应类型：": [
"供應類型：",
"Supply types: ",
"Jenis bekalan: ",
"ประเภทที่จัดหา: "
],
"保存失败:": [
"保存失敗:",
"Save failed:",
"Gagal disimpan:",
"บันทึกไม่สำเร็จ:"
],
"修改": [
"修改",
"Edit",
"Ubah",
"แก้ไข"
],
"修改后会影响": [
"修改後會影響",
"Changing this affects",
"Perubahan ini menjejaskan",
"การแก้ไขจะมีผลกับ"
],
"停用": [
"停用",
"Disable",
"Nyahaktif",
"ปิดใช้งาน"
],
"停用失败:": [
"停用失敗:",
"Failed to disable:",
"Gagal menyahaktif:",
"ปิดใช้งานไม่สำเร็จ:"
],
"全部分类": [
"全部分類",
"All categories",
"Semua kategori",
"ทุกหมวด"
],
"全部设计师": [
"全部設計師",
"All designers",
"Semua pereka",
"นักออกแบบทั้งหมด"
],
"全部门店(通用)": [
"全部門店(通用)",
"All stores (shared)",
"Semua kedai (umum)",
"ทุกสาขา (ใช้ร่วม)"
],
"公司财务": [
"公司財務",
"Company finance",
"Kewangan syarikat",
"การเงินบริษัท"
],
"公司财务（付款、看利润）": [
"公司財務（付款、看利潤）",
"Company finance (payments, profit)",
"Kewangan syarikat (bayaran, untung)",
"การเงินบริษัท (จ่ายเงิน ดูกำไร)"
],
"共": [
"共",
"Total",
"Jumlah",
"รวม"
],
"关闭付款窗口": [
"關閉付款窗口",
"Close payment window",
"Tutup tetingkap pembayaran",
"ปิดหน้าต่างชำระเงิน"
],
"其他项目": [
"其他項目",
"Other items",
"Item lain",
"รายการอื่นๆ"
],
"开 3–5 期付款": [
"開 3–5 期付款",
"Allow 3–5 instalments",
"Benarkan 3–5 ansuran",
"เปิดแบ่งจ่าย 3–5 งวดได้"
],
"店员开 3 期及以上，每期不能低于 5%": [
"店員開 3 期及以上，每期不能低於 5%",
"For 3 or more instalments opened by staff, each must be at least 5%",
"Bagi 3 ansuran atau lebih yang dibuka oleh staf, setiap ansuran mestilah sekurang-kurangnya 5%",
"พนักงานเปิด 3 งวดขึ้นไป แต่ละงวดต้องไม่ต่ำกว่า 5%"
],
"店员开 3 期及以上，首期不能低于 30%": [
"店員開 3 期及以上，首期不能低於 30%",
"For 3 or more instalments opened by staff, the first must be at least 30%",
"Bagi 3 ansuran atau lebih yang dibuka oleh staf, ansuran pertama mestilah sekurang-kurangnya 30%",
"พนักงานเปิด 3 งวดขึ้นไป งวดแรกต้องไม่ต่ำกว่า 30%"
],
"兼任（可多选，主职位之外再加的权限）": [
"兼任（可多選，主職位之外再加的權限）",
"Extra roles (multiple allowed, on top of the main role)",
"Peranan tambahan (boleh banyak, selain peranan utama)",
"บทบาทเสริม (เลือกได้หลายรายการ เพิ่มจากบทบาทหลัก)"
],
"冰箱": [
"冰箱",
"Refrigerator",
"Peti sejuk",
"ตู้เย็น"
],
"净收款（含整装）": [
"淨收款（含整裝）",
"Net received (incl. renovation)",
"Bersih diterima (termasuk ubah suai)",
"รับสุทธิ (รวมรีโนเวท)"
],
"净销售": [
"淨銷售",
"Net sales",
"Jualan bersih",
"ยอดขายสุทธิ"
],
"净销售(MYR)": [
"淨銷售(MYR)",
"Net sales (MYR)",
"Jualan bersih (MYR)",
"ยอดขายสุทธิ (MYR)"
],
"净销售（不含税）": [
"淨銷售（不含稅）",
"Net sales (excl. SST)",
"Jualan bersih (tanpa SST)",
"ยอดขายสุทธิ (ไม่รวมภาษี)"
],
"分批安装（现货先到先装）": [
"分批安裝（現貨先到先裝）",
"Install in batches (stock items first)",
"Pasang berperingkat (item stok dahulu)",
"ติดตั้งเป็นชุด (ของพร้อมส่งมาก่อนติดตั้งก่อน)"
],
"分类": [
"分類",
"Category",
"Kategori",
"หมวด"
],
"删除": [
"刪除",
"Delete",
"Padam",
"ลบ"
],
"刷新": [
"刷新",
"Refresh",
"Muat semula",
"รีเฟรช"
],
"区域": [
"區域",
"Region",
"Wilayah",
"ภูมิภาค"
],
"单 · 应返合计": [
"單 · 應返合計",
"orders · rebate total",
"pesanan · jumlah rebat",
"รายการ · ยอดคืนรวม"
],
"单位": [
"單位",
"Unit",
"Unit",
"หน่วย"
],
"卫生间": [
"衛生間",
"Bathroom",
"Bilik air",
"ห้องน้ำ"
],
"厨房五金": [
"廚房五金",
"Kitchen hardware",
"Perkakasan dapur",
"ฮาร์ดแวร์ห้องครัว"
],
"厨房柜": [
"廚房櫃",
"Kitchen cabinet",
"Kabinet dapur",
"ตู้ครัว"
],
"厨房水龙头": [
"廚房水龍頭",
"Kitchen tap",
"Pili dapur",
"ก๊อกน้ำห้องครัว"
],
"厨柜": [
"廚櫃",
"Kitchen cabinet",
"Kabinet dapur",
"ตู้ครัว"
],
"参与员工数": [
"參與員工數",
"Staff counted",
"Bilangan kakitangan",
"จำนวนพนักงาน"
],
"发 WhatsApp": [
"發 WhatsApp",
"Send WhatsApp",
"Hantar WhatsApp",
"ส่ง WhatsApp"
],
"发货地(填地址或城市;留空可清除):": [
"發貨地(填地址或城市;留空可清除):",
"Ships from (address or city; leave blank to clear):",
"Dihantar dari (alamat atau bandar; kosongkan untuk padam):",
"ส่งจาก (ที่อยู่หรือเมือง เว้นว่างเพื่อล้าง):"
],
"发货地（地址/城市）": [
"發貨地（地址/城市）",
"Ships from (address / city)",
"Dihantar dari (alamat / bandar)",
"ส่งจาก (ที่อยู่/เมือง)"
],
"只含「返点型 / 混合型」且有返点金额的订单。范围跟随你的权限:店长看本店、区域看本区、公司看全部。": [
"只含「返點型 / 混合型」且有返點金額的訂單。範圍跟隨你的權限:店長看本店、區域看本區、公司看全部。",
"Only \"rebate / mixed\" orders with a rebate amount. Scope follows your access: store managers see their store, regional managers their region, head office everything.",
"Hanya pesanan \"rebat / campuran\" yang ada rebat. Skop ikut akses anda: pengurus kedai lihat kedai sendiri, wilayah lihat wilayah, ibu pejabat lihat semua.",
"เฉพาะบิล \"คืนเงิน / ผสม\" ที่มียอดคืน ขอบเขตตามสิทธิ์: ผู้จัดการสาขาเห็นสาขาตน ภูมิภาคเห็นภูมิภาค บริษัทเห็นทั้งหมด"
],
"只有店长及以上可以核对现金收款": [
"只有店長及以上可以覈對現金收款",
"Only store managers and above can verify cash payments",
"Hanya pengurus kedai ke atas boleh mengesahkan bayaran tunai",
"เฉพาะผู้จัดการสาขาขึ้นไปที่ตรวจรับเงินสดได้"
],
"台灯": [
"檯燈",
"Table lamp",
"Lampu meja",
"โคมไฟตั้งโต๊ะ"
],
"合作模式": [
"合作模式",
"Partnership type",
"Jenis kerjasama",
"รูปแบบความร่วมมือ"
],
"合作模式 *": [
"合作模式 *",
"Partnership type *",
"Jenis kerjasama *",
"รูปแบบความร่วมมือ *"
],
"合页": [
"合頁",
"Hinge",
"Engsel",
"บานพับ"
],
"吊灯": [
"吊燈",
"Pendant light",
"Lampu gantung",
"โคมไฟระย้า"
],
"名称": [
"名稱",
"Name",
"Nama",
"ชื่อ"
],
"后台 RPC 不可用，请先在 Supabase 跑 reports_phase1_migration.sql": [
"後臺 RPC 不可用，請先在 Supabase 跑 reports_phase1_migration.sql",
"Back-end function unavailable; please run reports_phase1_migration.sql in Supabase first",
"Fungsi pelayan tidak tersedia; sila jalankan reports_phase1_migration.sql di Supabase dahulu",
"ฟังก์ชันหลังบ้านใช้ไม่ได้ กรุณารัน reports_phase1_migration.sql ใน Supabase ก่อน"
],
"后台表未建，请先跑 reports_phase1_migration.sql": [
"後臺表未建，請先跑 reports_phase1_migration.sql",
"Back-end table missing; please run reports_phase1_migration.sql first",
"Jadual pelayan belum dicipta; sila jalankan reports_phase1_migration.sql dahulu",
"ยังไม่มีตารางหลังบ้าน กรุณารัน reports_phase1_migration.sql ก่อน"
],
"含税单 / 不含税单": [
"含稅單 / 不含稅單",
"SST / non-SST orders",
"Pesanan SST / tanpa SST",
"บิลรวมภาษี / ไม่รวมภาษี"
],
"含税单总额": [
"含稅單總額",
"Total of SST orders",
"Jumlah pesanan SST",
"ยอดรวมบิลรวมภาษี"
],
"含税单数": [
"含稅單數",
"SST orders",
"Pesanan SST",
"จำนวนบิลรวมภาษี"
],
"含税总额(MYR)": [
"含稅總額(MYR)",
"Total incl. SST (MYR)",
"Jumlah termasuk SST (MYR)",
"ยอดรวมรวมภาษี (MYR)"
],
"启用(在开单时可被选中)": [
"啓用(在開單時可被選中)",
"Enabled (selectable when creating orders)",
"Aktif (boleh dipilih semasa buka pesanan)",
"เปิดใช้งาน (เลือกได้ตอนเปิดบิล)"
],
"员工": [
"員工",
"Staff",
"Kakitangan",
"พนักงาน"
],
"员工业绩 · 提成": [
"員工業績 · 提成",
"Staff performance · commission",
"Prestasi kakitangan · komisen",
"ผลงานพนักงาน · ค่าคอมมิชชัน"
],
"员工业绩排行（本月）": [
"員工業績排行（本月）",
"Staff ranking (this month)",
"Kedudukan kakitangan (bulan ini)",
"อันดับผลงานพนักงาน (เดือนนี้)"
],
"品类": [
"品類",
"Category",
"Kategori",
"หมวดสินค้า"
],
"品类提成比例配置": [
"品類提成比例配置",
"Commission rate by category",
"Kadar komisen ikut kategori",
"ตั้งอัตราค่าคอมตามหมวด"
],
"喷头": [
"噴頭",
"Shower head",
"Kepala pancuran",
"หัวฝักบัว"
],
"在新窗口打开": [
"在新窗口打開",
"Open in new window",
"Buka dalam tetingkap baharu",
"เปิดในหน้าต่างใหม่"
],
"地砖": [
"地磚",
"Floor tiles",
"Jubin lantai",
"กระเบื้องพื้น"
],
"地胶": [
"地膠",
"Vinyl flooring",
"Lantai vinil",
"พื้นไวนิล"
],
"坐便": [
"坐便",
"Toilet",
"Tandas duduk",
"ชักโครก"
],
"墙砖": [
"牆磚",
"Wall tiles",
"Jubin dinding",
"กระเบื้องผนัง"
],
"墙纸": [
"牆紙",
"Wallpaper",
"Kertas dinding",
"วอลเปเปอร์"
],
"壁灯": [
"壁燈",
"Wall light",
"Lampu dinding",
"โคมไฟผนัง"
],
"复制链接": [
"複製鏈接",
"Copy link",
"Salin pautan",
"คัดลอกลิงก์"
],
"大理石": [
"大理石",
"Marble",
"Marmar",
"หินอ่อน"
],
"如 15 表示 -15%": [
"如 15 表示 -15%",
"e.g. 15 means -15%",
"cth. 15 bermaksud -15%",
"เช่น 15 หมายถึง -15%"
],
"如 5 表示返 5%": [
"如 5 表示返 5%",
"e.g. 5 means 5% rebate",
"cth. 5 bermaksud rebat 5%",
"เช่น 5 หมายถึงคืน 5%"
],
"如:Insta 引流来源 / 长期合作 / 银行账号 etc.": [
"如:Insta 引流來源 / 長期合作 / 銀行賬號 etc.",
"e.g. Instagram lead source / long-term partner / bank account etc.",
"cth. sumber Instagram / rakan jangka panjang / akaun bank dll.",
"เช่น ที่มาจาก Instagram / พันธมิตรระยะยาว / เลขบัญชี ฯลฯ"
],
"如:陈氏设计工作室": [
"如:陳氏設計工作室",
"e.g. Tan Design Studio",
"cth. Studio Reka Bentuk Tan",
"เช่น Tan Design Studio"
],
"如:陈设计 / Wong Designer": [
"如:陳設計 / Wong Designer",
"e.g. Tan Design / Wong Designer",
"cth. Tan Design / Wong Designer",
"เช่น Tan Design / Wong Designer"
],
"如需 3 期请让店长操作。": [
"如需 3 期請讓店長操作。",
"For 3 instalments, please ask the store manager.",
"Untuk 3 ansuran, sila minta pengurus kedai.",
"หากต้องการ 3 งวด กรุณาให้ผู้จัดการสาขาทำ"
],
"姓名 / 工作室": [
"姓名 / 工作室",
"Name / studio",
"Nama / studio",
"ชื่อ / สตูดิโอ"
],
"客户专享折扣 %": [
"客戶專享折扣 %",
"Customer discount %",
"Diskaun pelanggan %",
"ส่วนลดลูกค้า %"
],
"客户尚未在「查询端」完成电子签名。": [
"客戶尚未在「查詢端」完成電子簽名。",
"The customer has not yet e-signed on the order lookup page.",
"Pelanggan belum menandatangani secara elektronik di halaman semakan pesanan.",
"ลูกค้ายังไม่ได้เซ็นอิเล็กทรอนิกส์ในหน้าค้นหาคำสั่งซื้อ"
],
"客户折扣": [
"客戶折扣",
"Customer discount",
"Diskaun pelanggan",
"ส่วนลดลูกค้า"
],
"家电": [
"家電",
"Appliances",
"Perkakas elektrik",
"เครื่องใช้ไฟฟ้า"
],
"导出 CSV": [
"導出 CSV",
"Export CSV",
"Eksport CSV",
"ส่งออก CSV"
],
"导出 CSV（给会计师）": [
"導出 CSV（給會計師）",
"Export CSV (for the accountant)",
"Eksport CSV (untuk akauntan)",
"ส่งออก CSV (ให้นักบัญชี)"
],
"导出对账单 (Excel)": [
"導出對賬單 (Excel)",
"Export statement (Excel)",
"Eksport penyata (Excel)",
"ส่งออกใบกระทบยอด (Excel)"
],
"射灯": [
"射燈",
"Spotlight",
"Lampu sorot",
"ไฟสปอตไลท์"
],
"工作室 / 公司": [
"工作室 / 公司",
"Studio / company",
"Studio / syarikat",
"สตูดิโอ / บริษัท"
],
"已定价": [
"已定價",
"Priced",
"Berharga",
"ตั้งราคาแล้ว"
],
"已拒绝": [
"已拒絕",
"Rejected",
"Ditolak",
"ปฏิเสธแล้ว"
],
"已注册": [
"已註冊",
"Registered",
"Berdaftar",
"ลงทะเบียนแล้ว"
],
"已记录现金收款，需店长在「付款进度」点「核对确认」后才计入、才会推进订单状态。": [
"已記錄現金收款，需店長在「付款進度」點「覈對確認」後才計入、纔會推進訂單狀態。",
"Cash payment recorded. It counts — and moves the order forward — only after the store manager taps \"Verify\" under \"Payment progress\".",
"Bayaran tunai direkod. Ia hanya dikira — dan memajukan pesanan — selepas pengurus kedai menekan \"Sahkan\" di \"Kemajuan bayaran\".",
"บันทึกรับเงินสดแล้ว จะนับและเลื่อนสถานะคำสั่งซื้อได้หลังผู้จัดการสาขากด \"ตรวจยืนยัน\" ใน \"ความคืบหน้าการชำระ\""
],
"已通过": [
"已通過",
"Approved",
"Diluluskan",
"ผ่านแล้ว"
],
"床架": [
"牀架",
"Bed frame",
"Rangka katil",
"โครงเตียง"
],
"应付提成": [
"應付提成",
"Commission payable",
"Komisen perlu dibayar",
"ค่าคอมที่ต้องจ่าย"
],
"应付提成(MYR)": [
"應付提成(MYR)",
"Commission payable (MYR)",
"Komisen perlu dibayar (MYR)",
"ค่าคอมที่ต้องจ่าย (MYR)"
],
"应付提成合计": [
"應付提成合計",
"Total commission payable",
"Jumlah komisen perlu dibayar",
"รวมค่าคอมที่ต้องจ่าย"
],
"应缴 SST": [
"應繳 SST",
"SST payable",
"SST perlu dibayar",
"SST ที่ต้องชำระ"
],
"应缴 SST 6%": [
"應繳 SST 6%",
"SST payable 6%",
"SST perlu dibayar 6%",
"SST ที่ต้องชำระ 6%"
],
"应缴SST 6%(MYR)": [
"應繳SST 6%(MYR)",
"SST payable 6% (MYR)",
"SST perlu dibayar 6% (MYR)",
"SST ที่ต้องชำระ 6% (MYR)"
],
"应返合计": [
"應返合計",
"Rebate total",
"Jumlah rebat",
"ยอดคืนรวม"
],
"应返金额": [
"應返金額",
"Rebate amount",
"Jumlah rebat",
"ยอดเงินคืน"
],
"应返金额(MYR)": [
"應返金額(MYR)",
"Rebate amount (MYR)",
"Jumlah rebat (MYR)",
"ยอดเงินคืน (MYR)"
],
"店员提成 %": [
"店員提成 %",
"Staff commission %",
"Komisen kakitangan %",
"ค่าคอมพนักงาน %"
],
"店面将代表门店与客户共同认定本版设计与规格。": [
"店面將代表門店與客戶共同認定本版設計與規格。",
"The store confirms this design version and specifications together with the customer.",
"Kedai akan mengesahkan versi reka bentuk dan spesifikasi ini bersama pelanggan.",
"สาขาจะยืนยันแบบและสเปกฉบับนี้ร่วมกับลูกค้า"
],
"建议零售价": [
"建議零售價",
"Suggested retail price",
"Harga runcit dicadangkan",
"ราคาขายแนะนำ"
],
"建议零售价(改这里)": [
"建議零售價(改這裏)",
"Suggested retail price (edit here)",
"Harga runcit dicadangkan (ubah di sini)",
"ราคาขายแนะนำ (แก้ตรงนี้)"
],
"开单给公司：请填写公司名称、注册号和地址": [
"開單給公司：請填寫公司名稱、註冊號和地址",
"Billing a company: please fill in the company name, registration no. and address",
"Bil kepada syarikat: sila isi nama syarikat, no. pendaftaran dan alamat",
"ออกบิลในนามบริษัท: กรุณากรอกชื่อบริษัท เลขทะเบียน และที่อยู่"
],
"开单资料保存失败:": [
"開單資料保存失敗:",
"Failed to save billing details:",
"Gagal menyimpan butiran bil:",
"บันทึกข้อมูลออกบิลไม่สำเร็จ:"
],
"开启:": [
"開啓:",
"Opening:",
"Bukaan:",
"บานเปิด:"
],
"归属门店": [
"歸屬門店",
"Store",
"Kedai",
"สาขาที่สังกัด"
],
"当前没有\"已发货\"商品可标记到货（可能还有厂家未发货）": [
"當前沒有\"已發貨\"商品可標記到貨（可能還有廠家未發貨）",
"No \"shipped\" items to mark as arrived (some factories may not have shipped yet)",
"Tiada item \"dihantar\" untuk ditanda tiba (mungkin ada kilang belum menghantar)",
"ไม่มีสินค้า \"จัดส่งแล้ว\" ให้ทำเครื่องหมายว่าถึง (อาจมีโรงงานยังไม่ส่ง)"
],
"当前筛选下没有未结算的订单": [
"當前篩選下沒有未結算的訂單",
"No unsettled orders in the current filter",
"Tiada pesanan belum selesai dalam tapisan ini",
"ไม่มีรายการที่ยังไม่ชำระในตัวกรองนี้"
],
"当前订单不能继续延期，请刷新核对挂单状态": [
"當前訂單不能繼續延期，請刷新覈對掛單狀態",
"This order cannot be extended further; please refresh and check its hold status",
"Pesanan ini tidak boleh dilanjutkan lagi; sila muat semula dan semak status",
"คำสั่งซื้อนี้ขยายต่อไม่ได้ กรุณารีเฟรชและตรวจสถานะการพักบิล"
],
"当前零售价": [
"當前零售價",
"Current retail price",
"Harga runcit semasa",
"ราคาขายปัจจุบัน"
],
"待审核": [
"待審覈",
"Pending review",
"Menunggu semakan",
"รอตรวจสอบ"
],
"必填原因(如:厂家失联7天,实物已到店,需推进):": [
"必填原因(如:廠家失聯7天,實物已到店,需推進):",
"Reason required (e.g. factory unreachable for 7 days, goods already in store, needs to move on):",
"Sebab diperlukan (cth. kilang tidak dapat dihubungi 7 hari, barang sudah tiba, perlu diteruskan):",
"ต้องระบุเหตุผล (เช่น ติดต่อโรงงานไม่ได้ 7 วัน ของถึงร้านแล้ว ต้องดำเนินต่อ):"
],
"总成交额": [
"總成交額",
"Total sales",
"Jumlah jualan",
"ยอดขายรวม"
],
"总成交额(MYR)": [
"總成交額(MYR)",
"Total sales (MYR)",
"Jumlah jualan (MYR)",
"ยอดขายรวม (MYR)"
],
"总销售额": [
"總銷售額",
"Total sales",
"Jumlah jualan",
"ยอดขายรวม"
],
"总销售额(MYR)": [
"總銷售額(MYR)",
"Total sales (MYR)",
"Jumlah jualan (MYR)",
"ยอดขายรวม (MYR)"
],
"您的权限不足以执行此状态变更，操作已中止。": [
"您的權限不足以執行此狀態變更，操作已中止。",
"You do not have permission for this status change; the action was cancelled.",
"Anda tiada kebenaran untuk perubahan status ini; tindakan dibatalkan.",
"คุณไม่มีสิทธิ์เปลี่ยนสถานะนี้ ยกเลิกการดำเนินการแล้ว"
],
"成本是最新一批入库的进货价,只读;改成本请去仓库后台。": [
"成本是最新一批入庫的進貨價,只讀;改成本請去倉庫後臺。",
"Cost is the purchase price of the latest stock batch (read-only); change it in the warehouse system.",
"Kos ialah harga belian kelompok stok terkini (baca sahaja); ubah di sistem gudang.",
"ต้นทุนคือราคาซื้อของล็อตล่าสุด (อ่านอย่างเดียว) แก้ได้ที่ระบบคลัง"
],
"我的工地（监理）": [
"我的工地（監理）",
"My sites (supervisor)",
"Tapak saya (penyelia)",
"ไซต์ของฉัน (ผู้ควบคุมงาน)"
],
"所属店面": [
"所屬店面",
"Store",
"Kedai",
"สาขาที่สังกัด"
],
"所选月份暂无业绩": [
"所選月份暫無業績",
"No sales in the selected month",
"Tiada jualan pada bulan dipilih",
"ไม่มียอดขายในเดือนที่เลือก"
],
"所选月份暂无数据": [
"所選月份暫無數據",
"No data for the selected month",
"Tiada data untuk bulan dipilih",
"ไม่มีข้อมูลในเดือนที่เลือก"
],
"手机号码位数不足（至少7位）": [
"手機號碼位數不足（至少7位）",
"Phone number too short (at least 7 digits)",
"Nombor telefon terlalu pendek (sekurang-kurangnya 7 digit)",
"เบอร์โทรสั้นเกินไป (อย่างน้อย 7 หลัก)"
],
"手机号码位数过多（最多12位）": [
"手機號碼位數過多（最多12位）",
"Phone number too long (at most 12 digits)",
"Nombor telefon terlalu panjang (maksimum 12 digit)",
"เบอร์โทรยาวเกินไป (ไม่เกิน 12 หลัก)"
],
"打开个人看板": [
"打開個人看板",
"Open personal dashboard",
"Buka papan pemuka peribadi",
"เปิดแดชบอร์ดส่วนตัว"
],
"折扣型必须填客户折扣 %": [
"折扣型必須填客戶折扣 %",
"Discount type requires a customer discount %",
"Jenis diskaun memerlukan % diskaun pelanggan",
"แบบส่วนลดต้องกรอก % ส่วนลดลูกค้า"
],
"抛釉": [
"拋釉",
"Glazed polished",
"Sayu digilap",
"เคลือบเงา"
],
"抽屉": [
"抽屜",
"Drawer",
"Laci",
"ลิ้นชัก"
],
"拉手": [
"拉手",
"Handle",
"Pemegang",
"มือจับ"
],
"挂单延期失败：": [
"掛單延期失敗：",
"Failed to extend hold: ",
"Gagal melanjutkan tempoh: ",
"ขยายเวลาพักบิลไม่สำเร็จ: "
],
"按月明细": [
"按月明細",
"Monthly detail",
"Butiran bulanan",
"รายละเอียดรายเดือน"
],
"按月统计每位设计师应返的返点(返点 = 客户实付 × 返点率,下单时锁定)。": [
"按月統計每位設計師應返的返點(返點 = 客戶實付 × 返點率,下單時鎖定)。",
"Monthly rebate owed to each designer (rebate = customer paid × rebate rate, locked when the order is placed).",
"Rebat bulanan untuk setiap pereka (rebat = bayaran pelanggan × kadar rebat, dikunci semasa pesanan dibuat).",
"สรุปเงินคืนรายเดือนของนักออกแบบแต่ละคน (เงินคืน = ยอดลูกค้าจ่าย × อัตราคืน ล็อกตอนเปิดบิล)"
],
"排名": [
"排名",
"Rank",
"Kedudukan",
"อันดับ"
],
"推拉门": [
"推拉門",
"Sliding door",
"Pintu gelangsar",
"ประตูบานเลื่อน"
],
"提成比例配置": [
"提成比例配置",
"Commission rates",
"Kadar komisen",
"ตั้งค่าอัตราค่าคอม"
],
"搜索 SKU / 名称": [
"搜索 SKU / 名稱",
"Search SKU / name",
"Cari SKU / nama",
"ค้นหา SKU / ชื่อ"
],
"搜索供应商(名称 / 电话 / 发货地)": [
"搜索供應商(名稱 / 電話 / 發貨地)",
"Search suppliers (name / phone / ships from)",
"Cari pembekal (nama / telefon / dihantar dari)",
"ค้นหาผู้จำหน่าย (ชื่อ / โทร / ส่งจาก)"
],
"搜索姓名 / 电话 / 工作室": [
"搜索姓名 / 電話 / 工作室",
"Search name / phone / studio",
"Cari nama / telefon / studio",
"ค้นหาชื่อ / โทร / สตูดิโอ"
],
"搜索姓名/手机号…": [
"搜索姓名/手機號…",
"Search name / phone…",
"Cari nama / telefon…",
"ค้นหาชื่อ / เบอร์โทร…"
],
"撤销": [
"撤銷",
"Undo",
"Batal",
"ยกเลิก"
],
"操作": [
"操作",
"Actions",
"Tindakan",
"การดำเนินการ"
],
"改设计师档案不影响历史订单的财务(订单已锁定当时的折扣/返点率)。": [
"改設計師檔案不影響歷史訂單的財務(訂單已鎖定當時的折扣/返點率)。",
"Editing a designer's profile does not change past orders (each order locked its discount / rebate rate).",
"Mengubah profil pereka tidak menjejaskan pesanan lama (setiap pesanan mengunci kadar diskaun / rebatnya).",
"แก้ข้อมูลนักออกแบบไม่กระทบบิลเก่า (บิลล็อกอัตราส่วนลด/เงินคืนไว้แล้ว)"
],
"整体": [
"整體",
"Whole",
"Keseluruhan",
"ทั้งชุด"
],
"整体橱柜": [
"整體櫥櫃",
"Fitted kitchen",
"Kabinet dapur lengkap",
"ชุดตู้ครัว"
],
"文件读取失败,请确认是从下载的模板填写的 Excel 文件。": [
"文件讀取失敗,請確認是從下載的模板填寫的 Excel 文件。",
"Could not read the file; please make sure it is the downloaded Excel template.",
"Fail tidak dapat dibaca; pastikan ia templat Excel yang dimuat turun.",
"อ่านไฟล์ไม่ได้ กรุณาตรวจว่าเป็นไฟล์ Excel จากแม่แบบที่ดาวน์โหลด"
],
"新增失败:": [
"新增失敗:",
"Failed to add:",
"Gagal menambah:",
"เพิ่มไม่สำเร็จ:"
],
"新增设计师": [
"新增設計師",
"Add designer",
"Tambah pereka",
"เพิ่มนักออกแบบ"
],
"施工监理": [
"施工監理",
"Site supervisor",
"Penyelia tapak",
"ผู้ควบคุมงาน"
],
"施工监理（只看自己的工地）": [
"施工監理（只看自己的工地）",
"Site supervisor (own sites only)",
"Penyelia tapak (tapak sendiri sahaja)",
"ผู้ควบคุมงาน (เห็นเฉพาะไซต์ตัวเอง)"
],
"无": [
"無",
"None",
"Tiada",
"ไม่มี"
],
"无手机号": [
"無手機號",
"No phone",
"Tiada telefon",
"ไม่มีเบอร์โทร"
],
"显示的是上次的数据，正在更新…": [
"顯示的是上次的數據，正在更新…",
"Showing the last saved data; updating…",
"Memaparkan data terakhir; sedang dikemas kini…",
"แสดงข้อมูลล่าสุดที่บันทึกไว้ กำลังอัปเดต…"
],
"智能坐便": [
"智能坐便",
"Smart toilet",
"Tandas pintar",
"ชักโครกอัจฉริยะ"
],
"智能马桶": [
"智能馬桶",
"Smart toilet",
"Tandas pintar",
"ชักโครกอัจฉริยะ"
],
"暂无用户": [
"暫無用戶",
"No users yet",
"Tiada pengguna lagi",
"ยังไม่มีผู้ใช้"
],
"月份": [
"月份",
"Month",
"Bulan",
"เดือน"
],
"木地板": [
"木地板",
"Wood flooring",
"Lantai kayu",
"พื้นไม้"
],
"未在「材料报价单」中解析到可导入的产品行": [
"未在「材料報價單」中解析到可導入的產品行",
"No importable product lines found in the material quote",
"Tiada baris produk yang boleh diimport dalam sebut harga bahan",
"ไม่พบรายการสินค้าที่นำเข้าได้ในใบเสนอราคาวัสดุ"
],
"未填": [
"未填",
"Not filled",
"Belum diisi",
"ยังไม่กรอก"
],
"未定价": [
"未定價",
"No price",
"Tiada harga",
"ยังไม่ตั้งราคา"
],
"未知": [
"未知",
"Unknown",
"Tidak diketahui",
"ไม่ทราบ"
],
"未知店面": [
"未知店面",
"Unknown store",
"Kedai tidak diketahui",
"สาขาไม่ทราบ"
],
"未设置": [
"未設置",
"Not set",
"Belum ditetapkan",
"ยังไม่ตั้งค่า"
],
"未设置产品类型": [
"未設置產品類型",
"No product types set",
"Jenis produk belum ditetapkan",
"ยังไม่ตั้งประเภทสินค้า"
],
"本单没有现货商品，无需出库（定制商品请走生产流程）": [
"本單沒有現貨商品，無需出庫（定製商品請走生產流程）",
"This order has no stock items to release (custom items go through production)",
"Pesanan ini tiada item stok untuk dikeluarkan (item tempahan melalui pengeluaran)",
"บิลนี้ไม่มีสินค้าพร้อมส่ง ไม่ต้องเบิกออก (สินค้าสั่งทำให้ผ่านขั้นตอนผลิต)"
],
"本月业绩 + 提成": [
"本月業績 + 提成",
"This month: sales + commission",
"Bulan ini: jualan + komisen",
"เดือนนี้: ยอดขาย + ค่าคอม"
],
"本期": [
"本期",
"This period",
"Tempoh ini",
"งวดนี้"
],
"本期没有需要返点的订单。换个月份或设计师试试。": [
"本期沒有需要返點的訂單。換個月份或設計師試試。",
"No rebate orders in this period. Try another month or designer.",
"Tiada pesanan rebat dalam tempoh ini. Cuba bulan atau pereka lain.",
"ไม่มีบิลที่ต้องคืนเงินในงวดนี้ ลองเปลี่ยนเดือนหรือนักออกแบบ"
],
"权限不足。本页需店长 L2+ 以上才能查看。": [
"權限不足。本頁需店長 L2+ 以上才能查看。",
"Insufficient permission. This page requires store manager (L2+) or above.",
"Kebenaran tidak mencukupi. Halaman ini memerlukan pengurus kedai (L2+) ke atas.",
"สิทธิ์ไม่พอ หน้านี้ต้องเป็นผู้จัดการสาขา (L2+) ขึ้นไป"
],
"柜体": [
"櫃體",
"Carcass",
"Badan kabinet",
"ตัวตู้"
],
"标配五金(如 HOPO全套侧压)": [
"標配五金(如 HOPO全套側壓)",
"Standard hardware (e.g. HOPO full side-press set)",
"Perkakasan standard (cth. set penuh HOPO)",
"ฮาร์ดแวร์มาตรฐาน (เช่น ชุด HOPO)"
],
"核对失败:": [
"覈對失敗:",
"Verification failed:",
"Pengesahan gagal:",
"ตรวจไม่สำเร็จ:"
],
"橱柜·五金升级": [
"櫥櫃·五金升級",
"Cabinet · Hardware upgrade",
"Kabinet · Naik taraf perkakasan",
"ตู้ครัว · อัปเกรดฮาร์ดแวร์"
],
"橱柜·吊柜": [
"櫥櫃·吊櫃",
"Cabinet · Wall units",
"Kabinet · Atas",
"ตู้ครัว · ตู้ลอย"
],
"橱柜·地柜": [
"櫥櫃·地櫃",
"Cabinet · Base units",
"Kabinet · Bawah",
"ตู้ครัว · ตู้ล่าง"
],
"橱柜·安装人工": [
"櫥櫃·安裝人工",
"Cabinet · Installation labour",
"Kabinet · Upah pemasangan",
"ตู้ครัว · ค่าแรงติดตั้ง"
],
"橱柜·电器开孔": [
"櫥櫃·電器開孔",
"Cabinet · Appliance cut-outs",
"Kabinet · Lubang perkakas",
"ตู้ครัว · เจาะช่องเครื่องใช้ไฟฟ้า"
],
"橱柜门": [
"櫥櫃門",
"Cabinet door",
"Pintu kabinet",
"บานตู้"
],
"正在读取文件…": [
"正在讀取文件…",
"Reading file…",
"Membaca fail…",
"กำลังอ่านไฟล์…"
],
"此操作会记入日志（含原因），不可悄悄进行。": [
"此操作會記入日誌（含原因），不可悄悄進行。",
"This action is logged with the reason and cannot be done silently.",
"Tindakan ini direkod bersama sebab dan tidak boleh dibuat secara senyap.",
"การดำเนินการนี้จะถูกบันทึกพร้อมเหตุผล ไม่สามารถทำแบบเงียบๆ ได้"
],
"步骤 1/4 运输方式:输入 land(陆运)/sea(海运)/air(空运)": [
"步驟 1/4 運輸方式:輸入 land(陸運)/sea(海運)/air(空運)",
"Step 1/4 Shipping method: enter land / sea / air",
"Langkah 1/4 Cara penghantaran: masukkan land / sea / air",
"ขั้นที่ 1/4 วิธีขนส่ง: พิมพ์ land / sea / air"
],
"步骤 2/4 物流公司(如:骐盛国际物流):": [
"步驟 2/4 物流公司(如:騏盛國際物流):",
"Step 2/4 Logistics company:",
"Langkah 2/4 Syarikat logistik:",
"ขั้นที่ 2/4 บริษัทขนส่ง:"
],
"步骤 3/4 物流单号:": [
"步驟 3/4 物流單號:",
"Step 3/4 Tracking number:",
"Langkah 3/4 Nombor penjejakan:",
"ขั้นที่ 3/4 เลขพัสดุ:"
],
"步骤 4/4 必填代行原因:": [
"步驟 4/4 必填代行原因:",
"Step 4/4 Reason for acting on behalf (required):",
"Langkah 4/4 Sebab bertindak bagi pihak (wajib):",
"ขั้นที่ 4/4 เหตุผลที่ทำแทน (จำเป็น):"
],
"比例必须在 0-100 之间": [
"比例必須在 0-100 之間",
"The rate must be between 0 and 100",
"Kadar mesti antara 0 dan 100",
"อัตราต้องอยู่ระหว่าง 0-100"
],
"毛利率": [
"毛利率",
"Gross margin",
"Margin kasar",
"อัตรากำไรขั้นต้น"
],
"水龙头": [
"水龍頭",
"Tap",
"Pili",
"ก๊อกน้ำ"
],
"沙发": [
"沙發",
"Sofa",
"Sofa",
"โซฟา"
],
"没有匹配的 SKU。换个搜索词或切分类试试。": [
"沒有匹配的 SKU。換個搜索詞或切分類試試。",
"No matching SKUs. Try another keyword or category.",
"Tiada SKU sepadan. Cuba kata kunci atau kategori lain.",
"ไม่พบ SKU ที่ตรงกัน ลองคำค้นหรือหมวดอื่น"
],
"没有匹配的设计师。点右上「＋ 新增设计师」开始建档。": [
"沒有匹配的設計師。點右上「＋ 新增設計師」開始建檔。",
"No matching designers. Tap \"＋ Add designer\" at the top right to create one.",
"Tiada pereka sepadan. Tekan \"＋ Tambah pereka\" di kanan atas untuk mencipta.",
"ไม่พบนักออกแบบ กด \"＋ เพิ่มนักออกแบบ\" มุมขวาบนเพื่อสร้าง"
],
"没有可出库的现货商品": [
"沒有可出庫的現貨商品",
"No stock items to release",
"Tiada item stok untuk dikeluarkan",
"ไม่มีสินค้าพร้อมส่งให้เบิกออก"
],
"没有可走仓库的现货商品。": [
"沒有可走倉庫的現貨商品。",
"No stock items can go through the warehouse.",
"Tiada item stok yang boleh melalui gudang.",
"ไม่มีสินค้าพร้อมส่งที่ส่งผ่านคลังได้"
],
"没有配置，请先跑 reports_phase1_migration.sql": [
"沒有配置，請先跑 reports_phase1_migration.sql",
"No settings yet; please run reports_phase1_migration.sql first",
"Tiada tetapan; sila jalankan reports_phase1_migration.sql dahulu",
"ยังไม่มีการตั้งค่า กรุณารัน reports_phase1_migration.sql ก่อน"
],
"油漆": [
"油漆",
"Paint",
"Cat",
"สี"
],
"洁具": [
"潔具",
"Sanitary ware",
"Kelengkapan sanitari",
"สุขภัณฑ์"
],
"洗手盆": [
"洗手盆",
"Wash basin",
"Sinki basuh tangan",
"อ่างล้างหน้า"
],
"洗菜盆": [
"洗菜盆",
"Kitchen sink",
"Sinki dapur",
"อ่างล้างจาน"
],
"洗衣机": [
"洗衣機",
"Washing machine",
"Mesin basuh",
"เครื่องซักผ้า"
],
"浴室": [
"浴室",
"Bathroom",
"Bilik mandi",
"ห้องน้ำ"
],
"浴室五金": [
"浴室五金",
"Bathroom accessories",
"Aksesori bilik mandi",
"อุปกรณ์ห้องน้ำ"
],
"浴缸": [
"浴缸",
"Bathtub",
"Tab mandi",
"อ่างอาบน้ำ"
],
"淋浴": [
"淋浴",
"Shower",
"Pancuran",
"ฝักบัว"
],
"淋浴房": [
"淋浴房",
"Shower enclosure",
"Kepungan pancuran",
"ห้องอาบน้ำฝักบัว"
],
"淋浴间": [
"淋浴間",
"Shower room",
"Ruang pancuran",
"ห้องอาบน้ำฝักบัว"
],
"混合单：可选「分批安装」让现货先到先装": [
"混合單：可選「分批安裝」讓現貨先到先裝",
"Mixed order: you may choose \"install in batches\" so stock items are installed first",
"Pesanan campuran: boleh pilih \"pasang berperingkat\" supaya item stok dipasang dahulu",
"บิลผสม: เลือก \"ติดตั้งเป็นชุด\" ให้ของพร้อมส่งติดตั้งก่อนได้"
],
"混合型至少填一项 %": [
"混合型至少填一項 %",
"Mixed type needs at least one %",
"Jenis campuran perlukan sekurang-kurangnya satu %",
"แบบผสมต้องกรอกอย่างน้อยหนึ่ง %"
],
"添加失败:": [
"添加失敗:",
"Failed to add:",
"Gagal menambah:",
"เพิ่มไม่สำเร็จ:"
],
"灯带": [
"燈帶",
"LED strip",
"Jalur LED",
"ไฟเส้น"
],
"灶": [
"竈",
"Hob",
"Dapur",
"เตา"
],
"烟机": [
"煙機",
"Cooker hood",
"Penghisap asap",
"เครื่องดูดควัน"
],
"烤箱": [
"烤箱",
"Oven",
"Ketuhar",
"เตาอบ"
],
"热水器": [
"熱水器",
"Water heater",
"Pemanas air",
"เครื่องทำน้ำอุ่น"
],
"现在不能生成付款链接": [
"現在不能生成付款鏈接",
"A payment link cannot be created right now",
"Pautan pembayaran tidak boleh dicipta sekarang",
"ยังสร้างลิงก์ชำระเงินไม่ได้ตอนนี้"
],
"现货商品已全部交仓库处理，无需重复出库": [
"現貨商品已全部交倉庫處理，無需重複出庫",
"All stock items are already with the warehouse; no need to release again",
"Semua item stok sudah di gudang; tidak perlu dikeluarkan semula",
"สินค้าพร้อมส่งส่งให้คลังครบแล้ว ไม่ต้องเบิกซ้ำ"
],
"玻璃配置(如 信义5白+20A+5白)": [
"玻璃配置(如 信義5白+20A+5白)",
"Glass spec (e.g. Xinyi 5 clear + 20A + 5 clear)",
"Spesifikasi kaca (cth. Xinyi 5 jernih + 20A + 5 jernih)",
"สเปกกระจก (เช่น Xinyi 5 ใส + 20A + 5 ใส)"
],
"玻璃门": [
"玻璃門",
"Glass door",
"Pintu kaca",
"ประตูกระจก"
],
"生成 HitPay 付款链接失败": [
"生成 HitPay 付款鏈接失敗",
"Failed to create the HitPay payment link",
"Gagal mencipta pautan pembayaran HitPay",
"สร้างลิงก์ชำระเงิน HitPay ไม่สำเร็จ"
],
"生成中…": [
"生成中…",
"Generating…",
"Menjana…",
"กำลังสร้าง…"
],
"电话": [
"電話",
"Phone",
"Telefon",
"โทรศัพท์"
],
"登记失败": [
"登記失敗",
"Failed to record",
"Gagal direkod",
"บันทึกไม่สำเร็จ"
],
"的订单算提成（已有订单按建单时的规则不变）。": [
"的訂單算提成（已有訂單按建單時的規則不變）。",
"orders (existing orders keep the rule from when they were created).",
"pesanan (pesanan sedia ada kekal dengan peraturan semasa dicipta).",
"บิล (บิลเดิมใช้กฎตอนสร้างตามเดิม)"
],
"看板 ›": [
"看板 ›",
"Dashboard ›",
"Papan pemuka ›",
"แดชบอร์ด ›"
],
"石材": [
"石材",
"Stone",
"Batu",
"หิน"
],
"石英石": [
"石英石",
"Quartz",
"Kuarza",
"ควอตซ์"
],
"砖": [
"磚",
"Tiles",
"Jubin",
"กระเบื้อง"
],
"硅藻泥": [
"硅藻泥",
"Diatom mud",
"Lumpur diatom",
"ไดอะตอม"
],
"确认": [
"確認",
"Confirm",
"Sahkan",
"ยืนยัน"
],
"确认你已核对此笔现金收款无误？核对后该笔现金才计入收款、才会推进订单。": [
"確認你已覈對此筆現金收款無誤？覈對後該筆現金才計入收款、纔會推進訂單。",
"Confirm you have checked this cash payment? Only after verification is it counted and the order moves forward.",
"Sahkan anda telah menyemak bayaran tunai ini? Hanya selepas disahkan ia dikira dan pesanan diteruskan.",
"ยืนยันว่าตรวจเงินสดรายการนี้ถูกต้อง? หลังตรวจแล้วจึงนับเป็นรายรับและเลื่อนสถานะได้"
],
"确认删除此设计师档案?该操作不可恢复。": [
"確認刪除此設計師檔案?該操作不可恢復。",
"Delete this designer profile? This cannot be undone.",
"Padam profil pereka ini? Tidak boleh dipulihkan.",
"ลบข้อมูลนักออกแบบนี้? ไม่สามารถกู้คืนได้"
],
"确认失败": [
"確認失敗",
"Confirmation failed",
"Pengesahan gagal",
"ยืนยันไม่สำเร็จ"
],
"确认收款": [
"確認收款",
"Confirm payment",
"Sahkan bayaran",
"ยืนยันรับเงิน"
],
"确认本版图纸已与客户当面/电话核对无误？": [
"確認本版圖紙已與客戶當面/電話覈對無誤？",
"Confirm this drawing version has been checked with the customer in person / by phone?",
"Sahkan versi lukisan ini telah disemak bersama pelanggan secara bersemuka / telefon?",
"ยืนยันว่าแบบฉบับนี้ตรวจกับลูกค้าแล้ว (ต่อหน้า/ทางโทรศัพท์)?"
],
"确认要继续提交吗？": [
"確認要繼續提交嗎？",
"Continue submitting?",
"Teruskan penghantaran?",
"ยืนยันส่งต่อหรือไม่?"
],
"移门": [
"移門",
"Sliding door",
"Pintu gelangsar",
"ประตูบานเลื่อน"
],
"空调": [
"空調",
"Air conditioner",
"Penghawa dingin",
"เครื่องปรับอากาศ"
],
"窗": [
"窗",
"Window",
"Tingkap",
"หน้าต่าง"
],
"窗框": [
"窗框",
"Window frame",
"Bingkai tingkap",
"วงกบหน้าต่าง"
],
"等齐安装（所有货到齐后一次安装）": [
"等齊安裝（所有貨到齊後一次安裝）",
"Install together (once everything has arrived)",
"Pasang serentak (selepas semua barang tiba)",
"ติดตั้งครั้งเดียว (เมื่อของครบ)"
],
"筒灯": [
"筒燈",
"Downlight",
"Lampu siling",
"ไฟดาวน์ไลท์"
],
"结算状态": [
"結算狀態",
"Settlement status",
"Status penyelesaian",
"สถานะการชำระ"
],
"编号": [
"編號",
"Code",
"Kod",
"รหัส"
],
"编辑": [
"編輯",
"Edit",
"Sunting",
"แก้ไข"
],
"编辑产品类型": [
"編輯產品類型",
"Edit product types",
"Sunting jenis produk",
"แก้ไขประเภทสินค้า"
],
"编辑信息": [
"編輯信息",
"Edit details",
"Sunting butiran",
"แก้ไขข้อมูล"
],
"编辑发货地": [
"編輯發貨地",
"Edit ships-from",
"Sunting lokasi penghantaran",
"แก้ไขที่ส่งจาก"
],
"编辑类型": [
"編輯類型",
"Edit types",
"Sunting jenis",
"แก้ไขประเภท"
],
"编辑设计师": [
"編輯設計師",
"Edit designer",
"Sunting pereka",
"แก้ไขนักออกแบบ"
],
"网络还没连上，正在等待… 登录状态还在，不用重新输入密码。": [
"網絡還沒連上，正在等待… 登錄狀態還在，不用重新輸入密碼。",
"Waiting for the network… You are still logged in; no need to re-enter your password.",
"Menunggu rangkaian… Anda masih log masuk; tidak perlu masukkan kata laluan semula.",
"รอเชื่อมต่อเครือข่าย… ยังเข้าสู่ระบบอยู่ ไม่ต้องใส่รหัสผ่านใหม่"
],
"联系电话": [
"聯繫電話",
"Contact phone",
"Telefon",
"เบอร์ติดต่อ"
],
"联系电话(可留空):": [
"聯繫電話(可留空):",
"Contact phone (optional):",
"Telefon (pilihan):",
"เบอร์ติดต่อ (ไม่บังคับ):"
],
"背后给钱": [
"背後給錢",
"Paid behind the scenes",
"Dibayar secara belakang",
"จ่ายลับหลัง"
],
"胶条": [
"膠條",
"Sealing strip",
"Jalur pengedap",
"ยางขอบ"
],
"膨胀螺丝": [
"膨脹螺絲",
"Wall anchor",
"Bolt dinding",
"พุก"
],
"若付款页面无法显示，请": [
"若付款頁面無法顯示，請",
"If the payment page does not show, please",
"Jika halaman pembayaran tidak dipaparkan, sila",
"หากหน้าชำระเงินไม่แสดง กรุณา"
],
"行": [
"行",
"line(s)",
"baris",
"แถว"
],
"衣柜·五金升级": [
"衣櫃·五金升級",
"Wardrobe · Hardware upgrade",
"Almari · Naik taraf perkakasan",
"ตู้เสื้อผ้า · อัปเกรดฮาร์ดแวร์"
],
"衣柜·内部配件": [
"衣櫃·內部配件",
"Wardrobe · Inner fittings",
"Almari · Aksesori dalaman",
"ตู้เสื้อผ้า · อุปกรณ์ภายใน"
],
"衣柜·安装人工": [
"衣櫃·安裝人工",
"Wardrobe · Installation labour",
"Almari · Upah pemasangan",
"ตู้เสื้อผ้า · ค่าแรงติดตั้ง"
],
"衣柜·柜体": [
"衣櫃·櫃體",
"Wardrobe · Carcass",
"Almari · Badan",
"ตู้เสื้อผ้า · ตัวตู้"
],
"衣柜·柜门": [
"衣櫃·櫃門",
"Wardrobe · Doors",
"Almari · Pintu",
"ตู้เสื้อผ้า · บานตู้"
],
"角色": [
"角色",
"Role",
"Peranan",
"บทบาท"
],
"订单 PDF 生成失败 / Unable to generate order PDF": [
"訂單 PDF 生成失敗 / Unable to generate order PDF",
"Unable to generate order PDF",
"Gagal menjana PDF pesanan",
"สร้าง PDF คำสั่งซื้อไม่สำเร็จ"
],
"订单暂不能整单发货：": [
"訂單暫不能整單發貨：",
"The order cannot be shipped in full yet:",
"Pesanan belum boleh dihantar sepenuhnya:",
"คำสั่งซื้อยังส่งทั้งบิลไม่ได้:"
],
"订单需由客户在「查询端」完成电子签名后自动完成并进入质保，店员无法直接标记完成。": [
"訂單需由客戶在「查詢端」完成電子簽名後自動完成並進入質保，店員無法直接標記完成。",
"The order completes and enters warranty automatically once the customer e-signs on the lookup page; staff cannot mark it complete directly.",
"Pesanan selesai dan masuk waranti secara automatik selepas pelanggan menandatangani di halaman semakan; kakitangan tidak boleh menandakannya selesai.",
"คำสั่งซื้อจะเสร็จและเข้าประกันอัตโนมัติเมื่อลูกค้าเซ็นในหน้าค้นหา พนักงานทำเครื่องหมายเสร็จเองไม่ได้"
],
"订单需由客户在「查询端」电子签名后自动完成并进入质保，店员无法直接标记完成。": [
"訂單需由客戶在「查詢端」電子簽名後自動完成並進入質保，店員無法直接標記完成。",
"The order completes and enters warranty automatically once the customer e-signs on the lookup page; staff cannot mark it complete directly.",
"Pesanan selesai dan masuk waranti secara automatik selepas pelanggan menandatangani di halaman semakan; kakitangan tidak boleh menandakannya selesai.",
"คำสั่งซื้อจะเสร็จและเข้าประกันอัตโนมัติเมื่อลูกค้าเซ็นในหน้าค้นหา พนักงานทำเครื่องหมายเสร็จเองไม่ได้"
],
"让客户": [
"讓客戶",
"Discount to customer",
"Diskaun kepada pelanggan",
"ลดให้ลูกค้า"
],
"记录失败:": [
"記錄失敗:",
"Failed to record:",
"Gagal direkod:",
"บันทึกไม่สำเร็จ:"
],
"设计师": [
"設計師",
"Designer",
"Pereka",
"นักออกแบบ"
],
"设计师不存在": [
"設計師不存在",
"Designer not found",
"Pereka tidak ditemui",
"ไม่พบนักออกแบบ"
],
"设计师返点": [
"設計師返點",
"Designer rebate",
"Rebat pereka",
"เงินคืนนักออกแบบ"
],
"设计师返点 %": [
"設計師返點 %",
"Designer rebate %",
"Rebat pereka %",
"เงินคืนนักออกแบบ %"
],
"该厂家没有\"已发货\"商品可标记到货": [
"該廠家沒有\"已發貨\"商品可標記到貨",
"This factory has no \"shipped\" items to mark as arrived",
"Kilang ini tiada item \"dihantar\" untuk ditanda tiba",
"โรงงานนี้ไม่มีสินค้า \"จัดส่งแล้ว\" ให้ทำเครื่องหมายว่าถึง"
],
"该笔已被核对或不存在，无需重复操作": [
"該筆已被覈對或不存在，無需重複操作",
"Already verified or not found; nothing to do",
"Sudah disahkan atau tidak wujud; tiada tindakan",
"ตรวจแล้วหรือไม่มีรายการนี้ ไม่ต้องทำซ้ำ"
],
"详情": [
"詳情",
"Details",
"Butiran",
"รายละเอียด"
],
"请先在\"预约安装\"卡片中设置安装日期": [
"請先在\"預約安裝\"卡片中設置安裝日期",
"Please set the installation date in the \"Schedule installation\" card first",
"Sila tetapkan tarikh pemasangan dalam kad \"Jadual pemasangan\" dahulu",
"กรุณาตั้งวันติดตั้งในการ์ด \"นัดติดตั้ง\" ก่อน"
],
"请先部署挂单规则": [
"請先部署掛單規則",
"Please deploy the order hold rules first",
"Sila pasang peraturan tempoh pesanan dahulu",
"กรุณาติดตั้งกฎการพักบิลก่อน"
],
"请在 Supabase 后台 profiles 表手动插入：": [
"請在 Supabase 後臺 profiles 表手動插入：",
"Please insert manually into the profiles table in Supabase:",
"Sila masukkan secara manual ke jadual profiles di Supabase:",
"กรุณาเพิ่มเองในตาราง profiles ใน Supabase:"
],
"请填写500字以内的延期说明": [
"請填寫500字以內的延期說明",
"Please give an extension note of up to 500 characters",
"Sila beri nota lanjutan sehingga 500 aksara",
"กรุณาเขียนเหตุผลขยายเวลาไม่เกิน 500 ตัวอักษร"
],
"请填写供应商名称": [
"請填寫供應商名稱",
"Please enter the supplier name",
"Sila masukkan nama pembekal",
"กรุณากรอกชื่อผู้จำหน่าย"
],
"请填姓名": [
"請填姓名",
"Please enter a name",
"Sila masukkan nama",
"กรุณากรอกชื่อ"
],
"请复制付款链接发给客户：": [
"請複製付款鏈接發給客戶：",
"Please copy the payment link and send it to the customer:",
"Sila salin pautan pembayaran dan hantar kepada pelanggan:",
"กรุณาคัดลอกลิงก์ชำระเงินส่งให้ลูกค้า:"
],
"请把订单推进到「安装中」，并通知客户在订单查询页签名。": [
"請把訂單推進到「安裝中」，並通知客戶在訂單查詢頁簽名。",
"Please move the order to \"Installing\" and ask the customer to sign on the order lookup page.",
"Sila majukan pesanan ke \"Sedang dipasang\" dan minta pelanggan menandatangani di halaman semakan pesanan.",
"กรุณาเลื่อนคำสั่งซื้อเป็น \"กำลังติดตั้ง\" และแจ้งลูกค้าให้เซ็นในหน้าค้นหาคำสั่งซื้อ"
],
"请联系管理员检查数据库权限设置": [
"請聯繫管理員檢查數據庫權限設置",
"Please ask the administrator to check database permissions",
"Sila minta pentadbir menyemak kebenaran pangkalan data",
"กรุณาให้ผู้ดูแลตรวจสิทธิ์ฐานข้อมูล"
],
"请输入拒绝原因（将通知申请者）：": [
"請輸入拒絕原因（將通知申請者）：",
"Enter the reason for rejection (the applicant will be notified):",
"Masukkan sebab penolakan (pemohon akan dimaklumkan):",
"กรุณาใส่เหตุผลที่ปฏิเสธ (จะแจ้งผู้สมัคร):"
],
"请通知客户打开订单查询页手写签名——签名后订单将自动完成并进入质保，无需此按钮。": [
"請通知客戶打開訂單查詢頁手寫簽名——簽名後訂單將自動完成並進入質保，無需此按鈕。",
"Please ask the customer to sign on the order lookup page — the order then completes and enters warranty automatically; this button is not needed.",
"Sila minta pelanggan menandatangani di halaman semakan pesanan — pesanan kemudian selesai dan masuk waranti secara automatik; butang ini tidak diperlukan.",
"กรุณาแจ้งลูกค้าเปิดหน้าค้นหาคำสั่งซื้อและเซ็น หลังเซ็นคำสั่งซื้อจะเสร็จและเข้าประกันอัตโนมัติ ไม่ต้องใช้ปุ่มนี้"
],
"读取原单开单资料失败:": [
"讀取原單開單資料失敗:",
"Failed to read the original order billing details:",
"Gagal membaca butiran bil pesanan asal:",
"อ่านข้อมูลออกบิลของบิลเดิมไม่สำเร็จ:"
],
"读取挂单期限失败：": [
"讀取掛單期限失敗：",
"Failed to read the hold deadline: ",
"Gagal membaca tarikh akhir tempoh: ",
"อ่านกำหนดพักบิลไม่สำเร็จ: "
],
"财务 · 请款": [
"財務 · 請款",
"Finance · Expenses",
"Kewangan · Tuntutan",
"การเงิน · เบิกจ่าย"
],
"足额后系统会自动转为已付款。不能手动改为已付款。": [
"足額後系統會自動轉爲已付款。不能手動改爲已付款。",
"Once paid in full, the system marks it Paid automatically. It cannot be set to Paid manually.",
"Setelah dibayar penuh, sistem menandakannya Dibayar secara automatik. Tidak boleh ditetapkan secara manual.",
"เมื่อชำระครบ ระบบจะเปลี่ยนเป็นชำระแล้วอัตโนมัติ เปลี่ยนเองไม่ได้"
],
"运输方式必须是 land / sea / air": [
"運輸方式必須是 land / sea / air",
"Shipping method must be land / sea / air",
"Cara penghantaran mesti land / sea / air",
"วิธีขนส่งต้องเป็น land / sea / air"
],
"返点 = 客户实付 × 返点%(月底结)": [
"返點 = 客戶實付 × 返點%(月底結)",
"Rebate = customer paid × rebate % (settled at month end)",
"Rebat = bayaran pelanggan × rebat % (diselesaikan hujung bulan)",
"เงินคืน = ยอดลูกค้าจ่าย × % คืน (ชำระสิ้นเดือน)"
],
"返点型必须填设计师返点 %": [
"返點型必須填設計師返點 %",
"Rebate type requires a designer rebate %",
"Jenis rebat memerlukan % rebat pereka",
"แบบคืนเงินต้องกรอก % เงินคืนนักออกแบบ"
],
"返点率": [
"返點率",
"Rebate rate",
"Kadar rebat",
"อัตราคืน"
],
"返点率%": [
"返點率%",
"Rebate rate %",
"Kadar rebat %",
"อัตราคืน %"
],
"这是跨步/回退的「管理员强制改状态」操作，必须在下方备注里填写原因后才能保存。": [
"這是跨步/回退的「管理員強制改狀態」操作，必須在下方備註裏填寫原因後才能保存。",
"This skips or reverses a step (admin forced status change); enter the reason in the note below before saving.",
"Ini melangkau atau mengundur langkah (pentadbir paksa status); masukkan sebab dalam nota di bawah sebelum menyimpan.",
"นี่คือการข้าม/ย้อนขั้น (ผู้ดูแลบังคับเปลี่ยนสถานะ) ต้องกรอกเหตุผลในหมายเหตุด้านล่างก่อนบันทึก"
],
"这笔 HitPay 付款已完成，收款记录已更新。": [
"這筆 HitPay 付款已完成，收款記錄已更新。",
"This HitPay payment is complete and the payment record has been updated.",
"Bayaran HitPay ini selesai dan rekod bayaran telah dikemas kini.",
"การชำระผ่าน HitPay นี้เสร็จแล้ว อัปเดตบันทึกรับเงินแล้ว"
],
"这里维护合作设计师档案。开单时选了某位设计师 → 系统自动按其设置应用折扣或返点。": [
"這裏維護合作設計師檔案。開單時選了某位設計師 → 系統自動按其設置應用折扣或返點。",
"Manage partner designers here. When a designer is chosen on an order, the system applies their discount or rebate automatically.",
"Urus pereka rakan kongsi di sini. Apabila pereka dipilih dalam pesanan, sistem menggunakan diskaun atau rebat mereka secara automatik.",
"จัดการข้อมูลนักออกแบบพันธมิตรที่นี่ เมื่อเลือกนักออกแบบตอนเปิดบิล ระบบจะใช้ส่วนลดหรือเงินคืนตามที่ตั้งไว้อัตโนมัติ"
],
"这里维护开单时自动带的零售标价。每个 SKU 一个标价,留空则开单时手填。": [
"這裏維護開單時自動帶的零售標價。每個 SKU 一個標價,留空則開單時手填。",
"Manage the retail prices filled in automatically on orders. One price per SKU; leave blank to enter by hand.",
"Urus harga runcit yang diisi automatik dalam pesanan. Satu harga bagi setiap SKU; kosongkan untuk isi sendiri.",
"จัดการราคาขายที่เติมอัตโนมัติตอนเปิดบิล หนึ่งราคาต่อ SKU เว้นว่างเพื่อกรอกเอง"
],
"通用": [
"通用",
"Shared",
"Umum",
"ใช้ร่วม"
],
"釉": [
"釉",
"Glaze",
"Sayu",
"เคลือบ"
],
"釉面": [
"釉面",
"Glazed",
"Bersayu",
"ผิวเคลือบ"
],
"重试": [
"重試",
"Retry",
"Cuba lagi",
"ลองใหม่"
],
"铝合金": [
"鋁合金",
"Aluminium",
"Aluminium",
"อะลูมิเนียม"
],
"铝合金窗": [
"鋁合金窗",
"Aluminium window",
"Tingkap aluminium",
"หน้าต่างอะลูมิเนียม"
],
"铝合金门": [
"鋁合金門",
"Aluminium door",
"Pintu aluminium",
"ประตูอะลูมิเนียม"
],
"铰链": [
"鉸鏈",
"Hinge",
"Engsel",
"บานพับ"
],
"锁具": [
"鎖具",
"Locks",
"Kunci",
"กุญแจ"
],
"错误:": [
"錯誤:",
"Error:",
"Ralat:",
"ข้อผิดพลาด:"
],
"镜柜": [
"鏡櫃",
"Mirror cabinet",
"Kabinet cermin",
"ตู้กระจก"
],
"门": [
"門",
"Door",
"Pintu",
"ประตู"
],
"门板": [
"門板",
"Door panel",
"Panel pintu",
"บานประตู"
],
"门框": [
"門框",
"Door frame",
"Bingkai pintu",
"วงกบประตู"
],
"防滑": [
"防滑",
"Anti-slip",
"Anti-gelincir",
"กันลื่น"
],
"零售价": [
"零售價",
"Retail price",
"Harga runcit",
"ราคาขายปลีก"
],
"需要 L3+ 权限": [
"需要 L3+ 權限",
"Requires L3+ permission",
"Perlu kebenaran L3+",
"ต้องมีสิทธิ์ L3+"
],
"面盆柜": [
"面盆櫃",
"Vanity cabinet",
"Kabinet sinki",
"ตู้อ่างล้างหน้า"
],
"餐桌": [
"餐桌",
"Dining table",
"Meja makan",
"โต๊ะอาหาร"
],
"餐椅": [
"餐椅",
"Dining chair",
"Kerusi makan",
"เก้าอี้อาหาร"
],
"龙头": [
"龍頭",
"Tap",
"Pili",
"ก๊อก"
],
"👤 员工": [
"👤 員工",
"👤 Staff",
"👤 Kakitangan",
"👤 พนักงาน"
],
"💰 记支出 / 请款": [
"💰 記支出 / 請款",
"💰 Record expense / claim",
"💰 Rekod perbelanjaan / tuntutan",
"💰 บันทึกรายจ่าย / เบิกเงิน"
],
"📌 不含税单：默认；总额即净销售，无 SST。": [
"📌 不含稅單：默認；總額即淨銷售，無 SST。",
"📌 Non-SST orders: the default; the total is net sales with no SST.",
"📌 Pesanan tanpa SST: lalai; jumlah ialah jualan bersih tanpa SST.",
"📌 บิลไม่รวมภาษี: ค่าเริ่มต้น ยอดรวมคือยอดขายสุทธิ ไม่มี SST"
],
"📌 仅统计「已付款」且非「已取消 / 已关闭」订单。": [
"📌 僅統計「已付款」且非「已取消 / 已關閉」訂單。",
"📌 Only \"Paid\" orders that are not cancelled / closed are counted.",
"📌 Hanya pesanan \"Dibayar\" yang tidak dibatalkan / ditutup dikira.",
"📌 นับเฉพาะบิล \"ชำระแล้ว\" ที่ไม่ได้ยกเลิก/ปิด"
],
"📌 含税单先 ÷ 1.06 反推净额再算提成。": [
"📌 含稅單先 ÷ 1.06 反推淨額再算提成。",
"📌 For SST orders, net = total ÷ 1.06 before commission.",
"📌 Untuk pesanan SST, bersih = jumlah ÷ 1.06 sebelum komisen.",
"📌 บิลรวมภาษีคิดยอดสุทธิ = ยอด ÷ 1.06 ก่อนคิดค่าคอม"
],
"📌 含税单：店员开单时勾选了「含 SST 6%」的订单。系统按总额 ÷ 1.06 反推净销售额。": [
"📌 含稅單：店員開單時勾選了「含 SST 6%」的訂單。系統按總額 ÷ 1.06 反推淨銷售額。",
"📌 SST orders: orders where staff ticked \"Includes SST 6%\". Net sales = total ÷ 1.06.",
"📌 Pesanan SST: pesanan yang ditanda \"Termasuk SST 6%\". Jualan bersih = jumlah ÷ 1.06.",
"📌 บิลรวมภาษี: บิลที่ติ๊ก \"รวม SST 6%\" ยอดขายสุทธิ = ยอดรวม ÷ 1.06"
],
"📌 套餐单（描述含「套餐 / 整装 / package」）整单按 1.5% 算店员提成。": [
"📌 套餐單（描述含「套餐 / 整裝 / package」）整單按 1.5% 算店員提成。",
"📌 Package orders (description contains 套餐 / 整装 / package) earn 1.5% staff commission on the whole order.",
"📌 Pesanan pakej (keterangan mengandungi 套餐 / 整装 / package) mendapat komisen 1.5% atas keseluruhan pesanan.",
"📌 บิลแพ็กเกจ (คำอธิบายมี 套餐 / 整装 / package) คิดค่าคอมพนักงาน 1.5% ทั้งบิล"
],
"📌 提成按品类计算（套餐 1.5% / 橱柜 1% / 卫浴瓷砖地板衣柜 1% / 门窗 1%）。": [
"📌 提成按品類計算（套餐 1.5% / 櫥櫃 1% / 衛浴瓷磚地板衣櫃 1% / 門窗 1%）。",
"📌 Commission by category (package 1.5% / kitchen 1% / bathroom, tiles, flooring, wardrobe 1% / doors & windows 1%).",
"📌 Komisen ikut kategori (pakej 1.5% / dapur 1% / bilik air, jubin, lantai, almari 1% / pintu & tingkap 1%).",
"📌 ค่าคอมตามหมวด (แพ็กเกจ 1.5% / ตู้ครัว 1% / ห้องน้ำ กระเบื้อง พื้น ตู้เสื้อผ้า 1% / ประตูหน้าต่าง 1%)"
],
"📌 设计师返点单独由「设计师对账」页查看。": [
"📌 設計師返點單獨由「設計師對賬」頁查看。",
"📌 Designer rebates are shown on the \"Designer settlement\" page.",
"📌 Rebat pereka dipaparkan di halaman \"Penyelesaian pereka\".",
"📌 ดูเงินคืนนักออกแบบได้ที่หน้า \"กระทบยอดนักออกแบบ\""
],
"📦 仓管": [
"📦 倉管",
"📦 Warehouse",
"📦 Gudang",
"📦 คลังสินค้า"
],
"（可能权限不足或数据库已拒绝该操作）": [
"（可能權限不足或數據庫已拒絕該操作）",
"(possibly no permission, or the database rejected it)",
"(mungkin tiada kebenaran, atau ditolak pangkalan data)",
"(อาจไม่มีสิทธิ์ หรือฐานข้อมูลปฏิเสธ)"
],
"（在「商品明细」把它从「现货」改为「定制」并分配供应商）：": [
"（在「商品明細」把它從「現貨」改爲「定製」並分配供應商）：",
"(in \"Items\", change it from \"Stock\" to \"Custom\" and assign a supplier):",
"(dalam \"Item\", tukar daripada \"Stok\" kepada \"Tempahan\" dan tetapkan pembekal):",
"(ใน \"รายการสินค้า\" เปลี่ยนจาก \"พร้อมส่ง\" เป็น \"สั่งทำ\" และกำหนดผู้จำหน่าย):"
],
"（已有三方确认作废，需重新确认）": [
"（已有三方確認作廢，需重新確認）",
"(previous three-party confirmation voided; needs re-confirmation)",
"(pengesahan tiga pihak terdahulu dibatalkan; perlu disahkan semula)",
"(การยืนยันสามฝ่ายเดิมถูกยกเลิก ต้องยืนยันใหม่)"
],
"（此操作不扣库存，库存由仓库实际发货时扣减）": [
"（此操作不扣庫存，庫存由倉庫實際發貨時扣減）",
"(this does not deduct stock; stock is deducted when the warehouse actually dispatches)",
"(ini tidak menolak stok; stok ditolak semasa gudang menghantar)",
"(ไม่ตัดสต็อก สต็อกจะตัดเมื่อคลังจัดส่งจริง)"
],
"（现金，待店长核对后才计入）": [
"（現金，待店長覈對後才計入）",
"(cash — counted after store manager verification)",
"(tunai — dikira selepas pengesahan pengurus kedai)",
"(เงินสด นับหลังผู้จัดการสาขาตรวจ)"
],
"＋ 再加一行": [
"＋ 再加一行",
"＋ Add a line",
"＋ Tambah baris",
"＋ เพิ่มอีกแถว"
],
"＋ 新增设计师": [
"＋ 新增設計師",
"＋ Add designer",
"＋ Tambah pereka",
"＋ เพิ่มนักออกแบบ"
],
"，兼任:": [
"，兼任:",
", extra roles:",
", peranan tambahan:",
", บทบาทเสริม:"
],
"，区域:": [
"，區域:",
", region:",
", wilayah:",
", ภูมิภาค:"
],
"，所属店面：": [
"，所屬店面：",
", store: ",
", kedai: ",
", สาขา: "
],
"，需要": [
"，需要",
", requires",
", memerlukan",
", ต้องการ"
],
"生成中 / Generating…": [
"生成中 / Generating…",
"Generating…",
"Menjana…",
"กำลังสร้าง…"
],
"组件下载失败，请检查网络后再试 / Component failed to load, please check the network and try again": [
"組件下載失敗，請檢查網絡後再試 / Component failed to load, please check the network and try again",
"Component failed to load; please check the network and try again",
"Komponen gagal dimuatkan; sila semak rangkaian dan cuba lagi",
"โหลดส่วนประกอบไม่สำเร็จ กรุณาตรวจเครือข่ายแล้วลองใหม่"
],
"公司税务及收款资料待核实，请联系管理员。Company payment details require verification.": [
"公司稅務及收款資料待覈實，請聯繫管理員。Company payment details require verification.",
"Company payment details require verification. Please contact the administrator.",
"Butiran pembayaran syarikat perlu disahkan. Sila hubungi pentadbir.",
"ข้อมูลภาษีและการรับเงินของบริษัทรอตรวจสอบ กรุณาติดต่อผู้ดูแล"
],
"无法读取完整订单及收款资料，请稍后重试。Unable to load complete order and payment data.": [
"無法讀取完整訂單及收款資料，請稍後重試。Unable to load complete order and payment data.",
"Unable to load complete order and payment data. Please try again later.",
"Gagal memuatkan data pesanan dan bayaran yang lengkap. Sila cuba lagi kemudian.",
"โหลดข้อมูลคำสั่งซื้อและการชำระไม่ครบ กรุณาลองใหม่ภายหลัง"
],
"启用": [
"啓用",
"Enable",
"Aktifkan",
"เปิดใช้งาน"
],
"保存": [
"保存",
"Save",
"Simpan",
"บันทึก"
],
"暂无记录": [
"暫無記錄",
"No records yet",
"Tiada rekod lagi",
"ยังไม่มีบันทึก"
],
"个": [
"個",
"pcs",
"unit",
"ชิ้น"
]
};
window.STAFF_PHRASE_PATTERNS = {
"-{}% / 返 {}%": [
"-{1}% / 返 {2}%",
"-{1}% / rebate {2}%",
"-{1}% / rebat {2}%",
"-{1}% / คืน {2}%"
],
"{} 现在可以登录{}。": [
"{1} 現在可以登錄{2}。",
"{1} can now log in{2}.",
"{1} kini boleh log masuk{2}.",
"{1} เข้าสู่ระบบได้แล้ว{2}"
],
"{}延期次数已用完（{}/{}）": [
"{1}延期次數已用完（{2}/{3}）",
"{1}No extensions left ({2}/{3})",
"{1}Lanjutan sudah habis ({2}/{3})",
"{1}ใช้สิทธิ์ขยายครบแล้ว ({2}/{3})"
],
"· ⚠ {} 个 SKU 系统里没有,未更新": [
"· ⚠ {1} 個 SKU 系統裏沒有,未更新",
"· ⚠ {1} SKUs not found, not updated",
"· ⚠ {1} SKU tiada dalam sistem, tidak dikemas kini",
"· ⚠ {1} SKU ไม่มีในระบบ ไม่ได้อัปเดต"
],
"· ❌ {} 个保存失败": [
"· ❌ {1} 個保存失敗",
"· ❌ {1} failed to save",
"· ❌ {1} gagal disimpan",
"· ❌ บันทึกไม่สำเร็จ {1} รายการ"
],
"· 尚未确认备货：{}": [
"· 尚未確認備貨：{1}",
"· stock not yet confirmed: {1}",
"· stok belum disahkan: {1}",
"· ยังไม่ยืนยันเตรียมสินค้า: {1}"
],
"· 等待仓库发货：{}（请仓库在仓管端点「确认发货」）": [
"· 等待倉庫發貨：{1}（請倉庫在倉管端點「確認發貨」）",
"· awaiting warehouse dispatch: {1} (warehouse, please tap \"Confirm dispatch\")",
"· menunggu penghantaran gudang: {1} (gudang sila tekan \"Sahkan hantar\")",
"· รอคลังจัดส่ง: {1} (คลังกรุณากด \"ยืนยันจัดส่ง\")"
],
"· 跳过 {}(空/格式错)": [
"· 跳過 {1}(空/格式錯)",
"· skipped {1} (blank / bad format)",
"· dilangkau {1} (kosong / format salah)",
"· ข้าม {1} (ว่าง / รูปแบบผิด)"
],
"⚠ 以下 {} 行单价低于成本:": [
"⚠ 以下 {1} 行單價低於成本:",
"⚠ {1} lines below cost:",
"⚠ {1} baris di bawah kos:",
"⚠ {1} แถวราคาต่ำกว่าต้นทุน:"
],
"⚠ 卖跌破成本(成本 {}){}": [
"⚠ 賣跌破成本(成本 {1}){2}",
"⚠ Below cost (cost {1}){2}",
"⚠ Di bawah kos (kos {1}){2}",
"⚠ ต่ำกว่าต้นทุน (ต้นทุน {1}){2}"
],
"⚠【管理员强制改状态 {}→{}】原因：{}": [
"⚠【管理員強制改狀態 {1}→{2}】原因：{3}",
"⚠ [Admin forced status {1}→{2}] Reason: {3}",
"⚠ [Pentadbir paksa status {1}→{2}] Sebab: {3}",
"⚠ [ผู้ดูแลบังคับเปลี่ยนสถานะ {1}→{2}] เหตุผล: {3}"
],
"⚠️ 3 期单进入安装前，需先收齐第 1、2 期（合计 {}%）。": [
"⚠️ 3 期單進入安裝前，需先收齊第 1、2 期（合計 {1}%）。",
"⚠️ For a 3-instalment order, instalments 1 and 2 ({1}% in total) must be received before installation.",
"⚠️ Untuk pesanan 3 ansuran, ansuran 1 dan 2 (jumlah {1}%) mesti diterima sebelum pemasangan.",
"⚠️ คำสั่ง 3 งวดต้องรับงวด 1 และ 2 (รวม {1}%) ก่อนติดตั้ง"
],
"⚠️ 加载订单失败：{}": [
"⚠️ 加載訂單失敗：{1}",
"⚠️ Failed to load orders: {1}",
"⚠️ Gagal memuatkan pesanan: {1}",
"⚠️ โหลดคำสั่งซื้อไม่สำเร็จ: {1}"
],
"⚠️ 进入安装前需先收齐全部款项（{}%）。": [
"⚠️ 進入安裝前需先收齊全部款項（{1}%）。",
"⚠️ Full payment ({1}%) must be received before installation.",
"⚠️ Bayaran penuh ({1}%) mesti diterima sebelum pemasangan.",
"⚠️ ต้องรับชำระครบ ({1}%) ก่อนติดตั้ง"
],
"✅ {}已确认图纸": [
"✅ {1}已確認圖紙",
"✅ {1} confirmed the drawing",
"✅ {1} telah mengesahkan lukisan",
"✅ {1} ยืนยันแบบแล้ว"
],
"✅ 图纸已上传（v{}）": [
"✅ 圖紙已上傳（v{1}）",
"✅ Drawing uploaded (v{1})",
"✅ Lukisan dimuat naik (v{1})",
"✅ อัปโหลดแบบแล้ว (v{1})"
],
"✅ 已通知仓库：{} 件现货商品待发货": [
"✅ 已通知倉庫：{1} 件現貨商品待發貨",
"✅ Warehouse notified: {1} stock items to dispatch",
"✅ Gudang dimaklumkan: {1} item stok untuk dihantar",
"✅ แจ้งคลังแล้ว: สินค้าพร้อมส่ง {1} ชิ้นรอจัดส่ง"
],
"✅ 预计生产期已更新为 {} 天": [
"✅ 預計生產期已更新爲 {1} 天",
"✅ Expected production time updated to {1} days",
"✅ Tempoh pengeluaran dijangka dikemas kini kepada {1} hari",
"✅ อัปเดตระยะผลิตโดยประมาณเป็น {1} วัน"
],
"✓ 已批准{}": [
"✓ 已批准{1}",
"✓ Approved{1}",
"✓ Diluluskan{1}",
"✓ อนุมัติแล้ว{1}"
],
"✓ 已标记 {} 单为已结算。": [
"✓ 已標記 {1} 單爲已結算。",
"✓ Marked {1} orders as settled.",
"✓ {1} pesanan ditanda selesai.",
"✓ ทำเครื่องหมาย {1} รายการว่าชำระแล้ว"
],
"业务: {}": [
"業務: {1}",
"Sales: {1}",
"Jualan: {1}",
"ยอดขาย: {1}"
],
"仓库无货/不足（末件留样品，可发 {} / 需 {}）": [
"倉庫無貨/不足（末件留樣品，可發 {1} / 需 {2}）",
"Out of / low stock (last piece kept as sample; can ship {1} / need {2})",
"Stok tiada / tidak cukup (unit terakhir disimpan sebagai sampel; boleh hantar {1} / perlu {2})",
"คลังไม่มี/ไม่พอ (ชิ้นสุดท้ายเก็บเป็นตัวอย่าง ส่งได้ {1} / ต้องการ {2})"
],
"付款链接已复制（RM {}），可以发给客户。": [
"付款鏈接已複製（RM {1}），可以發給客戶。",
"Payment link copied (RM {1}); you can send it to the customer.",
"Pautan pembayaran disalin (RM {1}); boleh dihantar kepada pelanggan.",
"คัดลอกลิงก์ชำระเงินแล้ว (RM {1}) ส่งให้ลูกค้าได้"
],
"供应商分配保存失败（{} 条未保存，可能权限不足/被数据库拒绝）：": [
"供應商分配保存失敗（{1} 條未保存，可能權限不足/被數據庫拒絕）：",
"Failed to save supplier assignment ({1} not saved — possibly no permission / rejected by the database):",
"Gagal menyimpan pembekal ({1} tidak disimpan — mungkin tiada kebenaran / ditolak pangkalan data):",
"บันทึกการมอบหมายผู้จำหน่ายไม่สำเร็จ ({1} รายการ อาจไม่มีสิทธิ์/ฐานข้อมูลปฏิเสธ):"
],
"保存失败: {}": [
"保存失敗: {1}",
"Save failed: {1}",
"Gagal disimpan: {1}",
"บันทึกไม่สำเร็จ: {1}"
],
"信用代码: {}": [
"信用代碼: {1}",
"Registration no.: {1}",
"No. pendaftaran: {1}",
"เลขทะเบียน: {1}"
],
"修改「{}」→ 角色: {}{}，店面: {}{}": [
"修改「{1}」→ 角色: {2}{3}，店面: {4}{5}",
"Change \"{1}\" → role: {2}{3}, store: {4}{5}",
"Ubah \"{1}\" → peranan: {2}{3}, kedai: {4}{5}",
"เปลี่ยน \"{1}\" → บทบาท: {2}{3}, สาขา: {4}{5}"
],
"兼任：{}": [
"兼任：{1}",
"Extra roles: {1}",
"Peranan tambahan: {1}",
"บทบาทเสริม: {1}"
],
"切换安装方式为「{}」？": [
"切換安裝方式爲「{1}」？",
"Switch installation mode to \"{1}\"?",
"Tukar cara pemasangan kepada \"{1}\"?",
"เปลี่ยนวิธีติดตั้งเป็น \"{1}\"?"
],
"加载失败: {}": [
"加載失敗: {1}",
"Failed to load: {1}",
"Gagal dimuatkan: {1}",
"โหลดไม่สำเร็จ: {1}"
],
"加载失败：{}": [
"加載失敗：{1}",
"Failed to load: {1}",
"Gagal dimuatkan: {1}",
"โหลดไม่สำเร็จ: {1}"
],
"团队: {}": [
"團隊: {1}",
"Team: {1}",
"Pasukan: {1}",
"ทีม: {1}"
],
"工号: {}": [
"工號: {1}",
"Staff no.: {1}",
"No. pekerja: {1}",
"รหัสพนักงาน: {1}"
],
"已停用（{} 人）· 点开查看，可重新启用": [
"已停用（{1} 人）· 點開查看，可重新啓用",
"Disabled ({1}) · tap to view and re-enable",
"Dinyahaktif ({1}) · tekan untuk lihat dan aktifkan semula",
"ปิดใช้งาน ({1} คน) · กดเพื่อดูและเปิดใช้งานอีกครั้ง"
],
"已存在同名供应商「{}」,确定还要再建一个吗?": [
"已存在同名供應商「{1}」,確定還要再建一個嗎?",
"A supplier named \"{1}\" already exists. Create another one anyway?",
"Pembekal bernama \"{1}\" sudah wujud. Cipta satu lagi juga?",
"มีผู้จำหน่ายชื่อ \"{1}\" อยู่แล้ว ต้องการสร้างอีกหรือไม่?"
],
"已延期（{}/2次），新截止时间：{}": [
"已延期（{1}/2次），新截止時間：{2}",
"Extended ({1}/2); new deadline: {2}",
"Dilanjutkan ({1}/2); tarikh akhir baharu: {2}",
"ขยายแล้ว ({1}/2 ครั้ง) กำหนดใหม่: {2}"
],
"已显示全部 {} 张": [
"已顯示全部 {1} 張",
"Showing all {1}",
"Memaparkan kesemua {1}",
"แสดงครบ {1} รายการแล้ว"
],
"已更新 {} 提成比例": [
"已更新 {1} 提成比例",
"Updated commission rate for {1}",
"Kadar komisen {1} dikemas kini",
"อัปเดตอัตราค่าคอมของ {1} แล้ว"
],
"应返合计 {}": [
"應返合計 {1}",
"Rebate total {1}",
"Jumlah rebat {1}",
"ยอดคืนรวม {1}"
],
"店长核对现金收款 第{}期 {}%（核对人：{}）": [
"店長覈對現金收款 第{1}期 {2}%（覈對人：{3}）",
"Store manager verified cash — instalment {1} {2}% (by {3})",
"Pengurus kedai sahkan tunai — ansuran {1} {2}% (oleh {3})",
"ผู้จัดการสาขาตรวจรับเงินสด งวดที่ {1} {2}% (ผู้ตรวจ: {3})"
],
"您的权限（{}）不足以执行此状态变更{}。": [
"您的權限（{1}）不足以執行此狀態變更{2}。",
"Your role ({1}) cannot make this status change{2}.",
"Peranan anda ({1}) tidak boleh membuat perubahan status ini{2}.",
"สิทธิ์ของคุณ ({1}) ไม่พอสำหรับการเปลี่ยนสถานะนี้{2}"
],
"把当前筛选的 {} 单全部标记为\"已结算\"?": [
"把當前篩選的 {1} 單全部標記爲\"已結算\"?",
"Mark all {1} orders in the current filter as \"settled\"?",
"Tanda kesemua {1} pesanan dalam tapisan sebagai \"selesai\"?",
"ทำเครื่องหมาย {1} รายการในตัวกรองนี้ว่า \"ชำระแล้ว\" ทั้งหมด?"
],
"拒绝原因: {}": [
"拒絕原因: {1}",
"Reason for rejection: {1}",
"Sebab penolakan: {1}",
"เหตุผลที่ปฏิเสธ: {1}"
],
"改为「{}」？": [
"改爲「{1}」？",
"Change to \"{1}\"?",
"Tukar kepada \"{1}\"?",
"เปลี่ยนเป็น \"{1}\"?"
],
"显示更多（还有 {} 张）": [
"顯示更多（還有 {1} 張）",
"Show more ({1} left)",
"Tunjuk lagi ({1} lagi)",
"แสดงเพิ่ม (เหลือ {1})"
],
"月份:{}    设计师:{}    生成:{}": [
"月份:{1}    設計師:{2}    生成:{3}",
"Month: {1}    Designer: {2}    Generated: {3}",
"Bulan: {1}    Pereka: {2}    Dijana: {3}",
"เดือน: {1}    นักออกแบบ: {2}    สร้างเมื่อ: {3}"
],
"有 {} 行卖跌破成本,需店长账号才能提交": [
"有 {1} 行賣跌破成本,需店長賬號才能提交",
"{1} lines are below cost; a store manager account is needed to submit",
"{1} baris di bawah kos; akaun pengurus kedai diperlukan untuk menghantar",
"มี {1} แถวต่ำกว่าต้นทุน ต้องใช้บัญชีผู้จัดการสาขาจึงส่งได้"
],
"现已计入 {}%。现金需店长「核对确认」后才计入。": [
"現已計入 {1}%。現金需店長「覈對確認」後才計入。",
"{1}% now counted. Cash counts only after store manager verification.",
"{1}% kini dikira. Tunai hanya dikira selepas pengesahan pengurus kedai.",
"นับแล้ว {1}% เงินสดจะนับหลังผู้จัดการสาขาตรวจยืนยัน"
],
"申请店面: {}": [
"申請店面: {1}",
"Requested store: {1}",
"Kedai dipohon: {1}",
"สาขาที่ขอ: {1}"
],
"确认{}延期 +{} 天？用完后还剩 {} 次": [
"確認{1}延期 +{2} 天？用完後還剩 {3} 次",
"Confirm extending{1} by +{2} days? {3} extension(s) left afterwards",
"Sahkan lanjutan{1} +{2} hari? Tinggal {3} kali selepas ini",
"ยืนยันขยาย{1} +{2} วัน? หลังจากนี้เหลือ {3} ครั้ง"
],
"确认出库：{} 件现货商品已交仓库，待仓库实际发货": [
"確認出庫：{1} 件現貨商品已交倉庫，待倉庫實際發貨",
"Release confirmed: {1} stock items handed to the warehouse, awaiting dispatch",
"Pengeluaran disahkan: {1} item stok diserahkan kepada gudang, menunggu penghantaran",
"ยืนยันเบิก: สินค้าพร้อมส่ง {1} ชิ้นส่งให้คลังแล้ว รอคลังจัดส่ง"
],
"确认强制把状态从「{}」": [
"確認強制把狀態從「{1}」",
"Confirm forcing the status from \"{1}\"",
"Sahkan paksa status daripada \"{1}\"",
"ยืนยันบังคับเปลี่ยนสถานะจาก \"{1}\""
],
"确认批准 {} ({}) 的{}申请？": [
"確認批准 {1} ({2}) 的{3}申請？",
"Approve the {3} application from {1} ({2})?",
"Luluskan permohonan {3} daripada {1} ({2})?",
"อนุมัติคำขอ{3}ของ {1} ({2})?"
],
"确认把以下 {} 件现货商品交仓库发货？": [
"確認把以下 {1} 件現貨商品交倉庫發貨？",
"Hand these {1} stock items to the warehouse for dispatch?",
"Serahkan {1} item stok ini kepada gudang untuk dihantar?",
"ส่งสินค้าพร้อมส่ง {1} ชิ้นต่อไปนี้ให้คลังจัดส่ง?"
],
"确认收款 第{}期 {}% · {}": [
"確認收款 第{1}期 {2}% · {3}",
"Confirm payment — instalment {1} {2}% · {3}",
"Sahkan bayaran — ansuran {1} {2}% · {3}",
"ยืนยันรับเงิน งวดที่ {1} {2}% · {3}"
],
"确认收款：第{}期 {}% · {} {}？": [
"確認收款：第{1}期 {2}% · {3} {4}？",
"Confirm payment: instalment {1} {2}% · {3} {4}?",
"Sahkan bayaran: ansuran {1} {2}% · {3} {4}?",
"ยืนยันรับเงิน: งวดที่ {1} {2}% · {3} {4}?"
],
"第 {} 行": [
"第 {1} 行",
"Line {1}",
"Baris {1}",
"แถวที่ {1}"
],
"该设计师已被 {} 个订单引用,无法删除。要不要改成停用?(停用后开单时不会再列出)": [
"該設計師已被 {1} 個訂單引用,無法刪除。要不要改成停用?(停用後開單時不會再列出)",
"This designer is used by {1} orders and cannot be deleted. Disable instead? (They will no longer be listed when creating orders.)",
"Pereka ini digunakan oleh {1} pesanan dan tidak boleh dipadam. Nyahaktif sahaja? (Tidak lagi tersenarai semasa buka pesanan.)",
"นักออกแบบนี้ถูกใช้ใน {1} บิล ลบไม่ได้ เปลี่ยนเป็นปิดใช้งานแทน? (จะไม่แสดงตอนเปิดบิลอีก)"
],
"请在 Supabase 后台找到 {} 对应的 auth 用户 ID，在 profiles 表手动添加记录并设置 role={}。": [
"請在 Supabase 後臺找到 {1} 對應的 auth 用戶 ID，在 profiles 表手動添加記錄並設置 role={2}。",
"In Supabase, find the auth user ID for {1}, then add a record to the profiles table with role={2}.",
"Di Supabase, cari ID pengguna auth untuk {1}, kemudian tambah rekod di jadual profiles dengan role={2}.",
"ใน Supabase ให้หา auth user ID ของ {1} แล้วเพิ่มแถวในตาราง profiles โดยตั้ง role={2}"
],
"请输入1至{}的整数天数": [
"請輸入1至{1}的整數天數",
"Please enter a whole number of days from 1 to {1}",
"Sila masukkan bilangan hari dari 1 hingga {1}",
"กรุณาใส่จำนวนวันเป็นจำนวนเต็ม 1 ถึง {1}"
],
"错误：{}": [
"錯誤：{1}",
"Error: {1}",
"Ralat: {1}",
"ข้อผิดพลาด: {1}"
],
"验货核对未完成：{} 状态异常": [
"驗貨覈對未完成：{1} 狀態異常",
"Goods check not finished: {1} has an issue",
"Semakan barang belum selesai: {1} bermasalah",
"ตรวจรับสินค้ายังไม่เสร็จ: {1} สถานะผิดปกติ"
],
"📦 发货地：{}": [
"📦 發貨地：{1}",
"📦 Ships from: {1}",
"📦 Dihantar dari: {1}",
"📦 ส่งจาก: {1}"
],
"；⚠ 含 {} 件跌破成本(店长确认):{}": [
"；⚠ 含 {1} 件跌破成本(店長確認):{2}",
"; ⚠ includes {1} items below cost (store manager confirmed): {2}",
"; ⚠ termasuk {1} item di bawah kos (disahkan pengurus kedai): {2}",
"; ⚠ มี {1} ชิ้นต่ำกว่าต้นทุน (ผู้จัดการสาขายืนยัน): {2}"
],
"；另有 {} 件仓库无货需改厂家直发：{}": [
"；另有 {1} 件倉庫無貨需改廠家直髮：{2}",
"; another {1} items are out of stock and must ship direct from the factory: {2}",
"; {1} item lagi tiada stok dan mesti dihantar terus dari kilang: {2}",
"; อีก {1} ชิ้นไม่มีในคลัง ต้องให้โรงงานส่งตรง: {2}"
],
"您好 {}，您的订单 {} 货品已全部到货，安装日期预约为 {}，安装负责人：{}（{}），请确认是否方便，谢谢。": [
"您好 {1}，您的訂單 {2} 貨品已全部到貨，安裝日期預約爲 {3}，安裝負責人：{4}（{5}），請確認是否方便，謝謝。",
"Hello {1}, all items for your order {2} have arrived. Installation is scheduled for {3}, handled by {4} ({5}). Please let us know if this suits you. Thank you.",
"Hai {1}, semua barang untuk pesanan {2} anda telah tiba. Pemasangan dijadualkan pada {3}, dikendalikan oleh {4} ({5}). Sila maklumkan jika sesuai. Terima kasih.",
"สวัสดีค่ะ คุณ{1} สินค้าในคำสั่งซื้อ {2} มาครบแล้ว นัดติดตั้งวันที่ {3} ผู้รับผิดชอบ: {4} ({5}) กรุณายืนยันว่าสะดวกหรือไม่ ขอบคุณค่ะ"
],
"您好，这是您 HOUZY HOME 订单的付款链接（{} RM {}）：": [
"您好，這是您 HOUZY HOME 訂單的付款鏈接（{1} RM {2}）：",
"Hello, here is the payment link for your HOUZY HOME order ({1} RM {2}):",
"Hai, ini pautan pembayaran untuk pesanan HOUZY HOME anda ({1} RM {2}):",
"สวัสดีค่ะ นี่คือลิงก์ชำระเงินสำหรับคำสั่งซื้อ HOUZY HOME ของคุณ ({1} RM {2}):"
]
};
