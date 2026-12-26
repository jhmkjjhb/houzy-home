/* 全站钩子：每一页放跟那一页有关的一句话，引客人去 WhatsApp。五种语言，跟着 <html lang> 走。
 * 每个 WhatsApp 按钮的预填文字最后都有来源编号，例如 [官网 K2]：字母是哪一页，数字是哪一个钩子，见下面 PAGE。
 * 只写官网已有的事实。免费、限时、名额、送东西，要老板确认后才能加。
 * 这个文件要放在 ad-ref.js 前面，这样广告来源码会接在来源编号后面。 */
(function () {
  'use strict';
  var WA = 'https://wa.me/60105898786', NUM = '60105898786';
  var LG = ['zh-CN', 'zh-TW', 'en', 'ms', 'th'];
  var CLOSE = ["关闭", "關閉", "Close", "Tutup", "ปิด"];
  // 语言顺序：简体、繁体、英文、马来文、泰文。at = 放在哪个元素后面，c = 编号
  var PAGE = {
  "index": {
    "k": "H",
    "wide": 1,
    "ask": ["你好 HOUZY，我想咨询装修。", "你好 HOUZY，我想諮詢裝修。", "Hi HOUZY, I would like to ask about renovation.", "Hi HOUZY, saya nak tanya tentang ubah suai rumah.", "สวัสดี HOUZY อยากสอบถามเรื่องรีโนเวทบ้าน"],
    "own": {"#hp-wa3": "2", "#hp-planb": "3", "#hp-wa2": "4", ".side .cta": "6", "#hk-visit": "6"},
    "bands": [
      { "c": "5",
        "at": ".field > a[href=\"#about\"]",
        "t": ["只想做厨房，或者只换几扇窗？", "只想做廚房，或者只換幾扇窗？", "Just the kitchen, or only a few windows?", "Hanya dapur, atau beberapa tingkap sahaja?", "อยากทำแค่ครัว หรือเปลี่ยนแค่หน้าต่างบางบาน?"],
        "p": ["不用整间装。拍一张照片，写上想做哪一样，我们按那一样来报价。", "不用整間裝。拍一張照片，寫上想做哪一樣，我們按那一樣來報價。", "You don't have to do the whole house. Send a photo, tell us the one thing you want, and we quote just that.", "Tak perlu ubah suai seluruh rumah. Hantar gambar dan beritahu satu kerja yang anda mahu, kami sebut harga untuk kerja itu sahaja.", "ไม่ต้องทำทั้งหลัง ส่งรูปมา บอกว่าอยากทำส่วนไหน เราเสนอราคาเฉพาะส่วนนั้น"],
        "b": ["发照片问价", "發照片問價", "Send a photo for a price", "Hantar gambar untuk harga", "ส่งรูปถามราคา"],
        "m": ["你好 HOUZY，我只想做一样，想问价钱。\n想做：\n我接着发照片。", "你好 HOUZY，我只想做一樣，想問價錢。\n想做：\n我接著發照片。", "Hi HOUZY, I only want one thing done and would like a price.\nWhat I want: \nI'm sending a photo next.", "Hi HOUZY, saya hanya mahu buat satu kerja dan ingin tahu harga.\nKerja: \nSaya akan hantar gambar selepas ini.", "สวัสดี HOUZY อยากทำแค่ส่วนเดียว ขอทราบราคา\nอยากทำ: \nจะส่งรูปให้ต่อจากนี้"] }
    ],
    "text": [["#hk-hero", ["看你家装修多少钱", "看你家裝修多少錢", "See what your home would cost", "Lihat kos ubah suai rumah anda", "ดูว่ารีโนเวทบ้านคุณเท่าไร"]], ["[data-i18n=contact_p]", ["带平面图来展厅，当面比材料、谈预算", "帶平面圖來展廳，當面比材料、談預算", "Bring your floor plan to the showroom, compare materials and talk budget face to face", "Bawa pelan lantai ke bilik pameran, banding bahan dan bincang bajet secara bersemuka", "นำแปลนบ้านมาที่โชว์รูม เทียบวัสดุและคุยงบกันต่อหน้า"]], ["#hk-visit span", ["WhatsApp 约时间", "WhatsApp 約時間", "Pick a time on WhatsApp", "Tetapkan masa di WhatsApp", "นัดเวลาทาง WhatsApp"]]],
    "bar": {"t": ["选好房型，马上看到起价", "選好房型，馬上看到起價", "Pick your home type and see the starting price", "Pilih jenis rumah dan lihat harga permulaan", "เลือกแบบบ้าน แล้วเห็นราคาเริ่มต้นทันที"], "b": ["去看价钱", "去看價錢", "See the price", "Lihat harga", "ดูราคา"], "jump": "#packages", "t2": ["你选的房型和套餐已经写好，按一下就能问价", "你選的房型和套餐已經寫好，按一下就能問價", "Your home and package are written in. One tap to ask", "Rumah dan pakej anda sudah ditulis. Satu tekan untuk bertanya", "เขียนแบบบ้านและแพ็กเกจไว้แล้ว แตะครั้งเดียวก็ถามราคาได้"], "b2": ["WhatsApp 领取报价", "WhatsApp 領取報價", "Get my quote on WhatsApp", "Dapatkan harga di WhatsApp", "รับราคาทาง WhatsApp"]},
    "msg": {"6": ["你好 HOUZY，我想带平面图去 Mount Austin 展厅看材料，想约时间。\n日期：", "你好 HOUZY，我想帶平面圖去 Mount Austin 展廳看材料，想約時間。\n日期：", "Hi HOUZY, I would like to bring my floor plan to the Mount Austin showroom and see the materials.\nDate: ", "Hi HOUZY, saya mahu bawa pelan lantai ke bilik pameran Mount Austin untuk lihat bahan.\nTarikh: ", "สวัสดี HOUZY อยากนำแปลนบ้านไปดูวัสดุที่โชว์รูม Mount Austin ขอนัดเวลา\nวันที่: "]}
  },
  "collections": {
    "k": "S",
    "ask": ["你好 HOUZY，我想问 {n} 风格。", "你好 HOUZY，我想問 {n} 風格。", "Hi HOUZY, I would like to ask about the {n} style.", "Hi HOUZY, saya nak tanya tentang gaya {n}.", "สวัสดี HOUZY อยากสอบถามสไตล์ {n}"],
    "own": {"#ask": "1", "#ask2": "9"},
    "wide": 1,
    "bands": [
      { "c": "2",
        "at": "#gallery",
        "t": ["喜欢这一套？就照 {n} 给你家报价", "喜歡這一套？就照 {n} 給你家報價", "Like this one? Get {n} priced for your home", "Suka yang ini? Dapatkan harga {n} untuk rumah anda", "ชอบชุดนี้ไหม ขอราคา {n} สำหรับบ้านคุณ"],
        "p": ["把平面图发来，用料就照这一页的材料板来配，先估一个范围给你。", "把平面圖發來，用料就照這一頁的材料板來配，先估一個範圍給你。", "Send your floor plan. We match the material board on this page and give you a first estimate.", "Hantar pelan lantai anda. Kami ikut papan bahan di halaman ini dan beri anggaran awal.", "ส่งแปลนบ้านมา เราใช้วัสดุตามบอร์ดในหน้านี้ แล้วประเมินช่วงราคาให้ก่อน"],
        "b": ["领取同款报价", "領取同款報價", "Get this style priced", "Dapatkan harga gaya ini", "รับราคาสไตล์นี้"],
        "m": ["你好 HOUZY，我喜欢 {n} 风格，想领取同款报价。\n我接着发平面图。", "你好 HOUZY，我喜歡 {n} 風格，想領取同款報價。\n我接著發平面圖。", "Hi HOUZY, I like the {n} style and would like it priced for my home.\nI'm sending my floor plan next.", "Hi HOUZY, saya suka gaya {n} dan mahu sebut harga untuk rumah saya.\nSaya akan hantar pelan lantai selepas ini.", "สวัสดี HOUZY ชอบสไตล์ {n} อยากขอราคาสำหรับบ้าน\nจะส่งแปลนบ้านให้ต่อจากนี้"] }
    ],
    "text": [["#ask, #ask2", ["领取 {n} 同款报价", "領取 {n} 同款報價", "Get {n} priced for my home", "Dapatkan harga {n}", "รับราคาสไตล์ {n}"]]],
    "bar": {"t": ["喜欢 {n}？发平面图，先估一个范围", "喜歡 {n}？發平面圖，先估一個範圍", "Like {n}? Send your floor plan for a first estimate", "Suka {n}? Hantar pelan lantai untuk anggaran awal", "ชอบ {n} ไหม ส่งแปลนบ้านมา ประเมินช่วงราคาให้ก่อน"], "b": ["领取同款报价", "領取同款報價", "Get this style priced", "Dapatkan harga gaya ini", "รับราคาสไตล์นี้"], "m": ["你好 HOUZY，我喜欢 {n} 风格，想领取同款报价。\n我接着发平面图。", "你好 HOUZY，我喜歡 {n} 風格，想領取同款報價。\n我接著發平面圖。", "Hi HOUZY, I like the {n} style and would like it priced for my home.\nI'm sending my floor plan next.", "Hi HOUZY, saya suka gaya {n} dan mahu sebut harga untuk rumah saya.\nSaya akan hantar pelan lantai selepas ini.", "สวัสดี HOUZY ชอบสไตล์ {n} อยากขอราคาสำหรับบ้าน\nจะส่งแปลนบ้านให้ต่อจากนี้"]},
    "msg": {"1": ["你好 HOUZY，我喜欢 {n} 风格，想领取同款报价。\n我接着发平面图。", "你好 HOUZY，我喜歡 {n} 風格，想領取同款報價。\n我接著發平面圖。", "Hi HOUZY, I like the {n} style and would like it priced for my home.\nI'm sending my floor plan next.", "Hi HOUZY, saya suka gaya {n} dan mahu sebut harga untuk rumah saya.\nSaya akan hantar pelan lantai selepas ini.", "สวัสดี HOUZY ชอบสไตล์ {n} อยากขอราคาสำหรับบ้าน\nจะส่งแปลนบ้านให้ต่อจากนี้"], "9": ["你好 HOUZY，我喜欢 {n} 风格，想领取同款报价。\n我接着发平面图。", "你好 HOUZY，我喜歡 {n} 風格，想領取同款報價。\n我接著發平面圖。", "Hi HOUZY, I like the {n} style and would like it priced for my home.\nI'm sending my floor plan next.", "Hi HOUZY, saya suka gaya {n} dan mahu sebut harga untuk rumah saya.\nSaya akan hantar pelan lantai selepas ini.", "สวัสดี HOUZY ชอบสไตล์ {n} อยากขอราคาสำหรับบ้าน\nจะส่งแปลนบ้านให้ต่อจากนี้"]}
  },
  "kitchen": {
    "k": "K",
    "ask": ["你好 HOUZY，我想问铝合金橱柜。", "你好 HOUZY，我想問鋁合金櫥櫃。", "Hi HOUZY, I would like to ask about aluminium kitchens.", "Hi HOUZY, saya nak tanya tentang kabinet dapur aluminium.", "สวัสดี HOUZY อยากสอบถามตู้ครัวอะลูมิเนียม"],
    "own": {".kh .cta": "1", ".end .cta": "9"},
    "bands": [
      { "c": "2",
        "at": "#why",
        "t": ["水槽下面的柜板，已经发胀了吗？", "水槽下面的櫃板，已經發脹了嗎？", "Has the board under your sink started to swell?", "Papan kabinet di bawah sinki sudah mula kembang?", "แผ่นไม้ใต้ซิงก์เริ่มบวมแล้วหรือยัง?"],
        "p": ["拍一张你家厨房发来，先帮你看看适合哪种风格。", "拍一張你家廚房發來，先幫你看看適合哪種風格。", "Send a photo of your kitchen and we'll suggest a style that fits.", "Hantar gambar dapur anda, kami cadangkan gaya yang sesuai dahulu.", "ส่งรูปครัวของคุณมา เราช่วยดูก่อนว่าสไตล์ไหนเหมาะ"],
        "b": ["发厨房照片", "發廚房照片", "Send kitchen photos", "Hantar gambar dapur", "ส่งรูปครัว"],
        "m": ["你好 HOUZY，我想换铝合金橱柜，先发厨房照片给你看。\n喜欢的风格：", "你好 HOUZY，我想換鋁合金櫥櫃，先發廚房照片給你看。\n喜歡的風格：", "Hi HOUZY, I would like aluminium kitchen cabinets. I'm sending photos of my kitchen first.\nStyle I like: ", "Hi HOUZY, saya mahu tukar kepada kabinet dapur aluminium. Saya hantar gambar dapur dahulu.\nGaya yang saya suka: ", "สวัสดี HOUZY อยากเปลี่ยนเป็นตู้ครัวอะลูมิเนียม จะส่งรูปครัวให้ดูก่อน\nสไตล์ที่ชอบ: "] },
      { "c": "3",
        "at": "#layout",
        "t": ["量一下厨房的长和宽，就能问价", "量一下廚房的長和寬，就能問價", "Measure your kitchen, then ask for a price", "Ukur panjang dan lebar dapur, terus tanya harga", "วัดความยาวและความกว้างครัว ก็ถามราคาได้เลย"],
        "p": ["报价会把柜体、门板、台面和五金逐项列明，看得清楚再决定。", "報價會把櫃體、門板、台面和五金逐項列明，看得清楚再決定。", "The quote lists carcass, doors, worktop and hardware item by item, so you can see it all before deciding.", "Sebut harga menyenaraikan badan kabinet, pintu, permukaan kerja dan perkakasan satu persatu, supaya anda jelas sebelum buat keputusan.", "ใบเสนอราคาแยกรายการโครงตู้ หน้าบาน ท็อป และอุปกรณ์ ดูให้ชัดก่อนตัดสินใจ"],
        "b": ["发尺寸，领取橱柜报价", "發尺寸，領取櫥櫃報價", "Send sizes, get a kitchen quote", "Hantar ukuran, dapatkan harga dapur", "ส่งขนาด รับราคาตู้ครัว"],
        "m": ["你好 HOUZY，我想领取铝合金橱柜的报价。\n厨房长和宽：\n一字形、L 形、U 形还是中岛：", "你好 HOUZY，我想領取鋁合金櫥櫃的報價。\n廚房長和寬：\n一字形、L 形、U 形還是中島：", "Hi HOUZY, I would like a quote for an aluminium kitchen.\nKitchen length and width: \nStraight, L, U or island: ", "Hi HOUZY, saya mahu sebut harga kabinet dapur aluminium.\nPanjang dan lebar dapur: \nLurus, L, U atau island: ", "สวัสดี HOUZY ขอราคาตู้ครัวอะลูมิเนียม\nความยาวและความกว้างครัว: \nแบบตรง ตัว L ตัว U หรือมีไอส์แลนด์: "] }
    ],
    "bar": {"t": ["发一张厨房照片，先帮你配风格", "發一張廚房照片，先幫你配風格", "Send a kitchen photo and we'll suggest a style", "Hantar gambar dapur, kami cadangkan gaya", "ส่งรูปครัวมา เราช่วยเลือกสไตล์ให้"], "b": ["发厨房照片", "發廚房照片", "Send kitchen photos", "Hantar gambar dapur", "ส่งรูปครัว"], "m": ["你好 HOUZY，我想换铝合金橱柜，先发厨房照片给你看。\n喜欢的风格：", "你好 HOUZY，我想換鋁合金櫥櫃，先發廚房照片給你看。\n喜歡的風格：", "Hi HOUZY, I would like aluminium kitchen cabinets. I'm sending photos of my kitchen first.\nStyle I like: ", "Hi HOUZY, saya mahu tukar kepada kabinet dapur aluminium. Saya hantar gambar dapur dahulu.\nGaya yang saya suka: ", "สวัสดี HOUZY อยากเปลี่ยนเป็นตู้ครัวอะลูมิเนียม จะส่งรูปครัวให้ดูก่อน\nสไตล์ที่ชอบ: "]},
    "msg": {"9": ["你好 HOUZY，我想换铝合金橱柜，先发厨房照片给你看。\n喜欢的风格：", "你好 HOUZY，我想換鋁合金櫥櫃，先發廚房照片給你看。\n喜歡的風格：", "Hi HOUZY, I would like aluminium kitchen cabinets. I'm sending photos of my kitchen first.\nStyle I like: ", "Hi HOUZY, saya mahu tukar kepada kabinet dapur aluminium. Saya hantar gambar dapur dahulu.\nGaya yang saya suka: ", "สวัสดี HOUZY อยากเปลี่ยนเป็นตู้ครัวอะลูมิเนียม จะส่งรูปครัวให้ดูก่อน\nสไตล์ที่ชอบ: "], "1": ["你好 HOUZY，我想预约上门量厨房。\n地区：\n方便的时间：", "你好 HOUZY，我想預約上門量廚房。\n地區：\n方便的時間：", "Hi HOUZY, I would like to book a measuring visit for my kitchen.\nArea: \nGood time: ", "Hi HOUZY, saya mahu tempah lawatan ukuran untuk dapur.\nKawasan: \nMasa sesuai: ", "สวัสดี HOUZY อยากนัดวัดหน้างานครัว\nพื้นที่: \nเวลาที่สะดวก: "]}
  },
  "custom": {
    "k": "C",
    "ask": ["你好 HOUZY，我想问全屋定制柜。", "你好 HOUZY，我想問全屋定製櫃。", "Hi HOUZY, I would like to ask about custom cabinets.", "Hi HOUZY, saya nak tanya tentang kabinet tempahan.", "สวัสดี HOUZY อยากสอบถามตู้สั่งทำ"],
    "own": {".end .go": "9"},
    "bands": [
      { "c": "2",
        "at": "#doors",
        "t": ["家里哪一面墙，东西总是堆不下？", "家裡哪一面牆，東西總是堆不下？", "Which wall at home never has enough storage?", "Dinding mana di rumah yang tak pernah cukup ruang simpanan?", "ผนังไหนในบ้านที่เก็บของไม่เคยพอ?"],
        "p": ["拍下来，写上宽和高，先照那面墙排一版柜子给你看。", "拍下來，寫上寬和高，先照那面牆排一版櫃子給你看。", "Take a photo, add the width and height, and we'll plan a first set of cabinets for that wall.", "Ambil gambar, tulis lebar dan tinggi, kami susun satu cadangan kabinet untuk dinding itu dahulu.", "ถ่ายรูป เขียนความกว้างและความสูง เราจัดแบบตู้ชุดแรกให้ผนังนั้นก่อน"],
        "b": ["发照片，先排柜子", "發照片，先排櫃子", "Send a photo, get a layout", "Hantar gambar, dapatkan susunan", "ส่งรูป รับแบบตู้"],
        "m": ["你好 HOUZY，我家有一面墙想做柜子，发照片给你看。\n宽和高：\n想放什么：", "你好 HOUZY，我家有一面牆想做櫃子，發照片給你看。\n寬和高：\n想放什麼：", "Hi HOUZY, I have a wall I want cabinets on. I'm sending a photo.\nWidth and height: \nWhat I want to store: ", "Hi HOUZY, ada satu dinding yang saya mahu buat kabinet. Saya hantar gambar.\nLebar dan tinggi: \nBarang yang mahu disimpan: ", "สวัสดี HOUZY มีผนังหนึ่งด้านอยากทำตู้ จะส่งรูปให้ดู\nความกว้างและความสูง: \nอยากเก็บอะไร: "],
        "pos": "beforebegin" },
      { "c": "3",
        "at": "#hardware",
        "t": ["柜门、板材、五金都看过了，来问你那一套的价钱", "櫃門、板材、五金都看過了，來問你那一套的價錢", "Seen the doors, boards and hardware? Ask what yours would cost", "Sudah lihat pintu, papan dan perkakasan? Tanya harga untuk pilihan anda", "ดูหน้าบาน แผ่นไม้ และอุปกรณ์แล้ว ถามราคาชุดของคุณได้เลย"],
        "p": ["写上喜欢的柜门和大概尺寸，按你选的来报价。", "寫上喜歡的櫃門和大概尺寸，按你選的來報價。", "Tell us the door you like and rough sizes, and we quote what you chose.", "Tulis pintu yang anda suka dan ukuran anggaran, kami sebut harga ikut pilihan anda.", "บอกหน้าบานที่ชอบและขนาดคร่าว ๆ เราเสนอราคาตามที่คุณเลือก"],
        "b": ["领取柜子报价", "領取櫃子報價", "Get a cabinet quote", "Dapatkan harga kabinet", "รับราคาตู้"],
        "m": ["你好 HOUZY，我想领取定制柜的报价。\n喜欢的柜门：\n哪个房间：\n大概尺寸：", "你好 HOUZY，我想領取定製櫃的報價。\n喜歡的櫃門：\n哪個房間：\n大概尺寸：", "Hi HOUZY, I would like a quote for custom cabinets.\nDoor I like: \nRoom: \nRough size: ", "Hi HOUZY, saya mahu sebut harga kabinet tempahan.\nPintu yang saya suka: \nBilik: \nUkuran anggaran: ", "สวัสดี HOUZY ขอราคาตู้สั่งทำ\nหน้าบานที่ชอบ: \nห้อง: \nขนาดคร่าว ๆ: "] }
    ],
    "bar": {"t": ["拍一面墙，先排一版柜子", "拍一面牆，先排一版櫃子", "Send a photo of one wall for a first cabinet layout", "Hantar gambar satu dinding untuk cadangan kabinet", "ส่งรูปผนังหนึ่งด้าน รับแบบตู้ชุดแรก"], "b": ["发照片", "發照片", "Send a photo", "Hantar gambar", "ส่งรูป"], "m": ["你好 HOUZY，我家有一面墙想做柜子，发照片给你看。\n宽和高：\n想放什么：", "你好 HOUZY，我家有一面牆想做櫃子，發照片給你看。\n寬和高：\n想放什麼：", "Hi HOUZY, I have a wall I want cabinets on. I'm sending a photo.\nWidth and height: \nWhat I want to store: ", "Hi HOUZY, ada satu dinding yang saya mahu buat kabinet. Saya hantar gambar.\nLebar dan tinggi: \nBarang yang mahu disimpan: ", "สวัสดี HOUZY มีผนังหนึ่งด้านอยากทำตู้ จะส่งรูปให้ดู\nความกว้างและความสูง: \nอยากเก็บอะไร: "]},
    "msg": {"9": ["你好 HOUZY，我想做定制柜，把户型图发给你。\n想做的房间：", "你好 HOUZY，我想做定製櫃，把戶型圖發給你。\n想做的房間：", "Hi HOUZY, I would like custom cabinets. I'm sending my floor plan.\nRooms: ", "Hi HOUZY, saya mahu kabinet tempahan. Saya hantar pelan lantai.\nBilik: ", "สวัสดี HOUZY อยากทำตู้สั่งทำ จะส่งแปลนบ้านให้\nห้องที่อยากทำ: "]}
  },
  "bathroom": {
    "k": "B",
    "ask": ["你好 HOUZY，我想问浴室柜。", "你好 HOUZY，我想問浴室櫃。", "Hi HOUZY, I would like to ask about bathroom cabinets.", "Hi HOUZY, saya nak tanya tentang kabinet bilik air.", "สวัสดี HOUZY อยากสอบถามตู้อ่างล้างหน้า"],
    "own": {"#send": "1", "#bask": "3", "#sask": "4", ".end .go": "9"},
    "bands": [
      { "c": "2",
        "at": "#models",
        "t": ["浴室柜的门边，已经泡到起皮了？", "浴室櫃的門邊，已經泡到起皮了？", "Are your bathroom cabinet doors peeling from the damp?", "Pintu kabinet bilik air sudah mengelupas kerana lembap?", "ขอบบานตู้ห้องน้ำลอกเพราะความชื้นแล้วใช่ไหม?"],
        "p": ["换成不吸水的不锈钢柜体。量一下洗手台那面墙有多宽，发来就能问价。", "換成不吸水的不鏽鋼櫃體。量一下洗手台那面牆有多寬，發來就能問價。", "Change to a stainless steel carcass that doesn't absorb water. Measure the basin wall and send it for a price.", "Tukar kepada badan kabinet keluli tahan karat yang tidak menyerap air. Ukur lebar dinding sinki dan hantar untuk harga.", "เปลี่ยนเป็นโครงตู้สแตนเลสที่ไม่ดูดน้ำ วัดความกว้างผนังอ่างแล้วส่งมาถามราคาได้เลย"],
        "b": ["发尺寸，领取报价", "發尺寸，領取報價", "Send sizes, get a quote", "Hantar ukuran, dapatkan harga", "ส่งขนาด รับราคา"],
        "m": ["你好 HOUZY，我想领取浴室柜的报价。\n洗手台那面墙的宽度：\n喜欢的款式：\n我接着发照片。", "你好 HOUZY，我想領取浴室櫃的報價。\n洗手台那面牆的寬度：\n喜歡的款式：\n我接著發照片。", "Hi HOUZY, I would like a bathroom cabinet quote.\nWidth of the basin wall: \nStyle I like: \nI'm sending a photo next.", "Hi HOUZY, saya mahu sebut harga kabinet bilik air.\nLebar dinding sinki: \nGaya yang saya suka: \nSaya akan hantar gambar selepas ini.", "สวัสดี HOUZY ขอราคาตู้อ่างล้างหน้า\nความกว้างผนังอ่าง: \nแบบที่ชอบ: \nจะส่งรูปให้ต่อจากนี้"] }
    ],
    "bar": {"t": ["浴室有多宽？发来先配一套给你看", "浴室有多寬？發來先配一套給你看", "How wide is your bathroom? Send it and we'll put a set together", "Berapa lebar bilik air anda? Hantar dan kami padankan satu set", "ห้องน้ำกว้างเท่าไร ส่งมา เราจัดชุดให้ดูก่อน"], "b": ["发浴室尺寸", "發浴室尺寸", "Send bathroom size", "Hantar ukuran", "ส่งขนาด"], "m": ["你好 HOUZY，我想领取浴室柜的报价。\n洗手台那面墙的宽度：\n喜欢的款式：\n我接着发照片。", "你好 HOUZY，我想領取浴室櫃的報價。\n洗手台那面牆的寬度：\n喜歡的款式：\n我接著發照片。", "Hi HOUZY, I would like a bathroom cabinet quote.\nWidth of the basin wall: \nStyle I like: \nI'm sending a photo next.", "Hi HOUZY, saya mahu sebut harga kabinet bilik air.\nLebar dinding sinki: \nGaya yang saya suka: \nSaya akan hantar gambar selepas ini.", "สวัสดี HOUZY ขอราคาตู้อ่างล้างหน้า\nความกว้างผนังอ่าง: \nแบบที่ชอบ: \nจะส่งรูปให้ต่อจากนี้"]}
  },
  "bathroom-raze": {
    "k": "R",
    "ask": ["你好 HOUZY，我想问 RAZE 系列浴室。", "你好 HOUZY，我想問 RAZE 系列浴室。", "Hi HOUZY, I would like to ask about the RAZE bathroom series.", "Hi HOUZY, saya nak tanya tentang siri bilik air RAZE.", "สวัสดี HOUZY อยากสอบถามห้องน้ำซีรีส์ RAZE"],
    "own": {"#ask": "1", ".end .go": "9"},
    "bands": [],
    "bar": {"t": ["喜欢哪一间，发浴室尺寸来问价", "喜歡哪一間，發浴室尺寸來問價", "Found one you like? Send your bathroom size for a price", "Jumpa yang anda suka? Hantar ukuran bilik air untuk harga", "ชอบแบบไหน ส่งขนาดห้องน้ำมาถามราคา"], "b": ["发浴室尺寸", "發浴室尺寸", "Send bathroom size", "Hantar ukuran", "ส่งขนาด"], "m": ["你好 HOUZY，我喜欢 RAZE 系列，想问价钱。\n浴室长和宽：\n喜欢的款式：", "你好 HOUZY，我喜歡 RAZE 系列，想問價錢。\n浴室長和寬：\n喜歡的款式：", "Hi HOUZY, I like the RAZE series and would like a price.\nBathroom length and width: \nModel I like: ", "Hi HOUZY, saya suka siri RAZE dan ingin tahu harga.\nPanjang dan lebar bilik air: \nModel yang saya suka: ", "สวัสดี HOUZY ชอบซีรีส์ RAZE ขอทราบราคา\nความยาวและความกว้างห้องน้ำ: \nรุ่นที่ชอบ: "]}
  },
  "bathroom-tenne": {
    "k": "T",
    "ask": ["你好 HOUZY，我想问 TENNE 系列浴室。", "你好 HOUZY，我想問 TENNE 系列浴室。", "Hi HOUZY, I would like to ask about the TENNE bathroom series.", "Hi HOUZY, saya nak tanya tentang siri bilik air TENNE.", "สวัสดี HOUZY อยากสอบถามห้องน้ำซีรีส์ TENNE"],
    "own": {"#ask": "1", ".end .go": "9"},
    "bands": [],
    "bar": {"t": ["喜欢哪一间，发浴室尺寸来问价", "喜歡哪一間，發浴室尺寸來問價", "Found one you like? Send your bathroom size for a price", "Jumpa yang anda suka? Hantar ukuran bilik air untuk harga", "ชอบแบบไหน ส่งขนาดห้องน้ำมาถามราคา"], "b": ["发浴室尺寸", "發浴室尺寸", "Send bathroom size", "Hantar ukuran", "ส่งขนาด"], "m": ["你好 HOUZY，我喜欢 TENNE 系列，想问价钱。\n浴室长和宽：\n喜欢的款式：", "你好 HOUZY，我喜歡 TENNE 系列，想問價錢。\n浴室長和寬：\n喜歡的款式：", "Hi HOUZY, I like the TENNE series and would like a price.\nBathroom length and width: \nModel I like: ", "Hi HOUZY, saya suka siri TENNE dan ingin tahu harga.\nPanjang dan lebar bilik air: \nModel yang saya suka: ", "สวัสดี HOUZY ชอบซีรีส์ TENNE ขอทราบราคา\nความยาวและความกว้างห้องน้ำ: \nรุ่นที่ชอบ: "]}
  },
  "windows": {
    "k": "W",
    "ask": ["你好 HOUZY，我想问系统门窗。", "你好 HOUZY，我想問系統門窗。", "Hi HOUZY, I would like to ask about system windows.", "Hi HOUZY, saya nak tanya tentang tingkap sistem.", "สวัสดี HOUZY อยากสอบถามหน้าต่างระบบ"],
    "own": {".whero .cta": "1", "#videos .vwa": "4", ".end .cta": "9"},
    "bands": [
      { "c": "2",
        "at": "#pick",
        "t": ["下大雨的时候，窗边会渗水吗？", "下大雨的時候，窗邊會滲水嗎？", "Does water come in around your windows when it pours?", "Air masuk di tepi tingkap bila hujan lebat?", "เวลาฝนตกหนัก น้ำซึมตามขอบหน้าต่างไหม?"],
        "p": ["发窗户照片和楼层来，先给你建议系列和大概做法。", "發窗戶照片和樓層來，先給你建議系列和大概做法。", "Send photos and your floor level. We'll suggest the series and approach first.", "Hantar gambar tingkap dan tingkat rumah. Kami cadangkan siri dan cara dahulu.", "ส่งรูปหน้าต่างและชั้นของบ้านมา เราแนะนำซีรีส์และวิธีทำให้ก่อน"],
        "b": ["发窗户照片", "發窗戶照片", "Send window photos", "Hantar gambar tingkap", "ส่งรูปหน้าต่าง"],
        "m": ["你好 HOUZY，我想问换窗，发窗户照片给你看。\n住几楼：\n几扇窗：", "你好 HOUZY，我想問換窗，發窗戶照片給你看。\n住幾樓：\n幾扇窗：", "Hi HOUZY, I would like to replace my windows. I'm sending photos.\nFloor level: \nHow many windows: ", "Hi HOUZY, saya mahu tukar tingkap. Saya hantar gambar.\nTingkat rumah: \nBerapa tingkap: ", "สวัสดี HOUZY อยากเปลี่ยนหน้าต่าง จะส่งรูปให้ดู\nอยู่ชั้นไหน: \nกี่บาน: "] },
      { "c": "3",
        "at": "#options",
        "t": ["数一数，你家有几扇窗要换？", "數一數，你家有幾扇窗要換？", "How many windows do you want to change?", "Berapa tingkap di rumah anda perlu ditukar?", "ลองนับดู บ้านคุณต้องเปลี่ยนหน้าต่างกี่บาน?"],
        "p": ["报价一扇一扇列明，上门量尺不收费。", "報價一扇一扇列明，上門量尺不收費。", "The quote lists every window, and the measuring visit is free.", "Sebut harga menyenaraikan setiap tingkap, dan lawatan ukuran adalah percuma.", "ใบเสนอราคาแยกทีละบาน และวัดหน้างานฟรี"],
        "b": ["领取门窗报价", "領取門窗報價", "Get a window quote", "Dapatkan harga tingkap", "รับราคาหน้าต่าง"],
        "m": ["你好 HOUZY，我想领取门窗的报价。\n几扇窗、几扇门：\n住几楼：\n地区：", "你好 HOUZY，我想領取門窗的報價。\n幾扇窗、幾扇門：\n住幾樓：\n地區：", "Hi HOUZY, I would like a quote for windows and doors.\nHow many windows and doors: \nFloor level: \nArea: ", "Hi HOUZY, saya mahu sebut harga tingkap dan pintu.\nBerapa tingkap dan pintu: \nTingkat rumah: \nKawasan: ", "สวัสดี HOUZY ขอราคาหน้าต่างและประตู\nหน้าต่างและประตูกี่บาน: \nอยู่ชั้นไหน: \nพื้นที่: "] }
    ],
    "bar": {"t": ["发窗户照片和楼层，先给你建议系列", "發窗戶照片和樓層，先給你建議系列", "Send window photos and your floor level for a suggestion", "Hantar gambar tingkap dan tingkat rumah untuk cadangan", "ส่งรูปหน้าต่างและชั้นของบ้าน เราแนะนำซีรีส์ให้"], "b": ["发窗户照片", "發窗戶照片", "Send window photos", "Hantar gambar tingkap", "ส่งรูปหน้าต่าง"], "m": ["你好 HOUZY，我想问换窗，发窗户照片给你看。\n住几楼：\n几扇窗：", "你好 HOUZY，我想問換窗，發窗戶照片給你看。\n住幾樓：\n幾扇窗：", "Hi HOUZY, I would like to replace my windows. I'm sending photos.\nFloor level: \nHow many windows: ", "Hi HOUZY, saya mahu tukar tingkap. Saya hantar gambar.\nTingkat rumah: \nBerapa tingkap: ", "สวัสดี HOUZY อยากเปลี่ยนหน้าต่าง จะส่งรูปให้ดู\nอยู่ชั้นไหน: \nกี่บาน: "]},
    "msg": {"9": ["你好 HOUZY，我想问换窗，发窗户照片给你看。\n住几楼：\n几扇窗：", "你好 HOUZY，我想問換窗，發窗戶照片給你看。\n住幾樓：\n幾扇窗：", "Hi HOUZY, I would like to replace my windows. I'm sending photos.\nFloor level: \nHow many windows: ", "Hi HOUZY, saya mahu tukar tingkap. Saya hantar gambar.\nTingkat rumah: \nBerapa tingkap: ", "สวัสดี HOUZY อยากเปลี่ยนหน้าต่าง จะส่งรูปให้ดู\nอยู่ชั้นไหน: \nกี่บาน: "], "4": ["你好 HOUZY，我看了官网的门窗影片，想问问。\n想问哪一款：", "你好 HOUZY，我看了官網的門窗影片，想問問。\n想問哪一款：", "Hi HOUZY, I watched the window videos on your website and have a question.\nWhich one: ", "Hi HOUZY, saya sudah tonton video tingkap di laman web dan ingin bertanya.\nYang mana: ", "สวัสดี HOUZY ดูวิดีโอหน้าต่างบนเว็บแล้ว อยากสอบถาม\nรุ่นไหน: "], "1": ["你好 HOUZY，我想预约上门量窗。\n地区：\n住几楼：\n方便的时间：", "你好 HOUZY，我想預約上門量窗。\n地區：\n住幾樓：\n方便的時間：", "Hi HOUZY, I would like to book a measuring visit for my windows.\nArea: \nFloor level: \nGood time: ", "Hi HOUZY, saya mahu tempah lawatan ukuran tingkap.\nKawasan: \nTingkat rumah: \nMasa sesuai: ", "สวัสดี HOUZY อยากนัดวัดหน้าต่าง\nพื้นที่: \nอยู่ชั้นไหน: \nเวลาที่สะดวก: "]}
  },
  "craft": {
    "k": "J",
    "ask": ["你好 HOUZY，我想问装修施工。", "你好 HOUZY，我想問裝修施工。", "Hi HOUZY, I would like to ask about renovation works.", "Hi HOUZY, saya nak tanya tentang kerja ubah suai.", "สวัสดี HOUZY อยากสอบถามงานรีโนเวท"],
    "own": {".end .cta": "9"},
    "bands": [
      { "c": "2",
        "at": ".statement",
        "t": ["瓷砖贴上去，里面做得怎样你就看不到了", "瓷磚貼上去，裡面做得怎樣你就看不到了", "Once the tiles are up, you can't see what's behind them", "Selepas jubin dipasang, anda tak nampak apa yang ada di belakangnya", "พอปูกระเบื้องแล้ว ข้างในทำไว้อย่างไรก็มองไม่เห็น"],
        "p": ["所以要在盖起来之前查。告诉我们你家的房型，问问每一步怎么做、查什么。", "所以要在蓋起來之前查。告訴我們你家的房型，問問每一步怎麼做、查什麼。", "So it has to be checked before it is covered. Tell us your home type and ask how each step is done and checked.", "Jadi ia perlu disemak sebelum ditutup. Beritahu jenis rumah anda dan tanya cara setiap langkah dibuat dan disemak.", "จึงต้องตรวจก่อนปิดงาน บอกแบบบ้านของคุณ แล้วถามได้ว่าแต่ละขั้นทำและตรวจอย่างไร"],
        "b": ["问我家怎么做", "問我家怎麼做", "Ask about my home", "Tanya untuk rumah saya", "ถามสำหรับบ้านฉัน"],
        "m": ["你好 HOUZY，我看了你们的工序，想问我家怎么做。\n房型：\n现在的进度：", "你好 HOUZY，我看了你們的工序，想問我家怎麼做。\n房型：\n現在的進度：", "Hi HOUZY, I read about your build stages and would like to know how you would do my home.\nHome type: \nCurrent stage: ", "Hi HOUZY, saya sudah baca peringkat kerja anda dan ingin tahu cara untuk rumah saya.\nJenis rumah: \nPeringkat sekarang: ", "สวัสดี HOUZY อ่านขั้นตอนงานแล้ว อยากรู้ว่าบ้านของฉันจะทำอย่างไร\nแบบบ้าน: \nตอนนี้ถึงขั้นไหน: "] },
      { "c": "3",
        "at": "#step5",
        "t": ["你家现在装修到哪一步？", "你家現在裝修到哪一步？", "What stage is your renovation at?", "Ubah suai rumah anda di peringkat mana sekarang?", "ตอนนี้บ้านคุณรีโนเวทถึงขั้นไหน?"],
        "p": ["刚拿钥匙、旧屋要拆，还是已经在贴砖，发张照片说一下，我们接着谈。", "剛拿鑰匙、舊屋要拆，還是已經在貼磚，發張照片說一下，我們接著談。", "Just got the keys, pulling out the old, or already tiling? Send a photo and we'll take it from there.", "Baru dapat kunci, mahu pecah yang lama, atau sudah pasang jubin? Hantar gambar dan kita bincang dari situ.", "เพิ่งได้กุญแจ กำลังรื้อ หรือปูกระเบื้องแล้ว ส่งรูปมาเล่าให้ฟัง แล้วคุยกันต่อ"],
        "b": ["发现场照片", "發現場照片", "Send a site photo", "Hantar gambar tapak", "ส่งรูปหน้างาน"],
        "m": ["你好 HOUZY，我家正在准备装修，发现场照片给你看。\n房型：\n现在到哪一步：", "你好 HOUZY，我家正在準備裝修，發現場照片給你看。\n房型：\n現在到哪一步：", "Hi HOUZY, I'm getting ready to renovate and I'm sending photos of the site.\nHome type: \nCurrent stage: ", "Hi HOUZY, saya sedang bersedia untuk ubah suai dan akan hantar gambar tapak.\nJenis rumah: \nPeringkat sekarang: ", "สวัสดี HOUZY กำลังเตรียมรีโนเวท จะส่งรูปหน้างานให้ดู\nแบบบ้าน: \nตอนนี้ถึงขั้นไหน: "] }
    ],
    "bar": {"t": ["说一下房型和进度，问问你家怎么做", "說一下房型和進度，問問你家怎麼做", "Tell us your home type and stage, and ask how we'd do it", "Beritahu jenis rumah dan peringkat, tanya cara kami buat", "บอกแบบบ้านและขั้นตอนตอนนี้ แล้วถามว่าเราทำอย่างไร"], "b": ["WhatsApp 问做法", "WhatsApp 問做法", "Ask on WhatsApp", "Tanya di WhatsApp", "ถามทาง WhatsApp"], "m": ["你好 HOUZY，我看了你们的工序，想问我家怎么做。\n房型：\n现在的进度：", "你好 HOUZY，我看了你們的工序，想問我家怎麼做。\n房型：\n現在的進度：", "Hi HOUZY, I read about your build stages and would like to know how you would do my home.\nHome type: \nCurrent stage: ", "Hi HOUZY, saya sudah baca peringkat kerja anda dan ingin tahu cara untuk rumah saya.\nJenis rumah: \nPeringkat sekarang: ", "สวัสดี HOUZY อ่านขั้นตอนงานแล้ว อยากรู้ว่าบ้านของฉันจะทำอย่างไร\nแบบบ้าน: \nตอนนี้ถึงขั้นไหน: "]},
    "msg": {"9": ["你好 HOUZY，我看了你们的工序，想问我家怎么做。\n房型：\n现在的进度：", "你好 HOUZY，我看了你們的工序，想問我家怎麼做。\n房型：\n現在的進度：", "Hi HOUZY, I read about your build stages and would like to know how you would do my home.\nHome type: \nCurrent stage: ", "Hi HOUZY, saya sudah baca peringkat kerja anda dan ingin tahu cara untuk rumah saya.\nJenis rumah: \nPeringkat sekarang: ", "สวัสดี HOUZY อ่านขั้นตอนงานแล้ว อยากรู้ว่าบ้านของฉันจะทำอย่างไร\nแบบบ้าน: \nตอนนี้ถึงขั้นไหน: "]}
  }
  };
  var file = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index', P = PAGE[file];
  if (!P) return;
  function lang() { var l = document.documentElement.lang, i = LG.indexOf(l === 'zh' ? 'zh-CN' : l); return i < 0 ? 2 : i; }
  function t(a, v) { var s = a[lang()]; if (v) for (var k in v) s = s.split('{' + k + '}').join(v[k]); return s; }
  function esc(s) { var d = document.createElement('i'); d.textContent = s; return d.innerHTML; }
  function vars() { var s = document.querySelector('.c-name[aria-selected=true] strong'); return { n: s ? s.textContent : '' }; }
  function mark(code) { return (lang() < 2 ? '[官网 '.replace('网', lang() ? '網' : '网') : '[Web ') + P.k + code + ']'; }
  function link(msg, code) { return WA + '?text=' + encodeURIComponent(t(msg, vars()) + '\n' + mark(code)); }
  // 页面上本来就有的按钮：没有预填文字的补上这一页的话，有文字的只加来源编号
  function codeOf(a) {
    if (a.dataset.hk) return a.dataset.hk;
    for (var s in P.own) if (a.matches(s)) return P.own[s];
    return '0';
  }
  function tag(a) {
    var u; try { u = new URL(a.href); } catch (e) { return; }
    if (u.hostname !== 'wa.me' || u.pathname.slice(1) !== NUM) return;
    var c = codeOf(a), x = u.searchParams.get('text') || ''; if (/\[(官网|官網|Web) /.test(x)) return;
    if (P.msg && P.msg[c]) x = t(P.msg[c], vars()); else if (!x) x = t(P.ask, vars());
    a._raw = a.href; a.href = WA + '?text=' + encodeURIComponent(x + '\n' + mark(c)); a._tag = a.href;
  }
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href*="wa.me/"]'); if (a) tag(a); }, true);

  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
  var css = document.createElement('style');
  css.textContent = 
    '.hk{grid-column:1/-1;--hg:#806237;color:var(--ink);letter-spacing:.04em;text-align:start}' +
    '[data-time="evening"] .hk,[data-time="evening"] .hk-bar{--hg:#75572b}[data-time="night"] .hk,[data-time="night"] .hk-bar{--hg:#c8a96e}' +
    '.hk.in{max-width:1240px;margin:0 auto;padding:clamp(20px,3vw,36px) clamp(18px,4vw,56px)}' +
    '#gallery+.hk{margin-top:28px}.hk-w{display:flex;align-items:center;justify-content:space-between;gap:18px 40px;background:var(--tile);border-top:2px solid #b08d57;padding:clamp(24px,2.8vw,38px) clamp(20px,3vw,44px);transition:background-color 1.4s ease}' +
    '.hk .hk-t{margin:0;font:400 clamp(21px,2.2vw,30px)/1.45 var(--serif);letter-spacing:.05em;color:var(--ink);text-wrap:balance}' +
    '.hk .hk-p{margin:8px 0 0;font-size:15px;line-height:1.7;color:var(--soft);max-width:38em;text-wrap:pretty}' +
    'html:not([lang^="zh"]) .hk .hk-t{letter-spacing:.01em}' +
    '.hk-b{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:54px;padding:10px 24px;border-radius:8px;background:#008069;color:#fff!important;font:400 16px/1.35 var(--sans);letter-spacing:.03em;text-decoration:none!important;text-transform:none;text-align:center}' +
    '.hk-b:hover{background:#006b58}.hk-b svg{flex:none;width:19px;height:19px;fill:#fff}.hk-b.go svg{display:none}' +
    '.hk-bar{position:fixed;z-index:34;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;gap:12px 22px;padding:12px 104px calc(12px + env(safe-area-inset-bottom)) 20px;background:var(--bg);color:var(--ink);border-top:2px solid #b08d57;transform:translateY(110%);transition:transform .4s cubic-bezier(.2,.8,.2,1)}' +
    '.hk-bar.on{transform:none}.hk-bar p{margin:0;font:400 17px/1.45 var(--serif);letter-spacing:.04em}.hk-bar .hk-b{min-height:46px;padding:8px 18px;font-size:15px}' +
    '.hk-bar button{flex:none;width:44px;height:44px;padding:0;border:0;background:none;color:inherit;font:300 22px/1 var(--sans);cursor:pointer}' +
    '@media(min-width:900px){.hk-w .hk-b{white-space:nowrap}}' +
    '@media(max-width:899px){.hk-w{display:grid;gap:18px;padding:24px 20px}.hk-b{width:100%}' +
    '.hk-bar{display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:4px 8px;padding:8px 8px calc(12px + env(safe-area-inset-bottom)) 16px}.hk-bar p{font-size:15px}.hk-bar .hk-b{grid-column:1/-1;grid-row:2;width:auto;margin-right:8px}' +
    '.hk-on .hz-waf{opacity:0;pointer-events:none}}' +
    '@media(prefers-reduced-motion:reduce){.hk-bar{transition:none}}@media print{.hk-bar{display:none}}';
  document.head.appendChild(css);

  var made = [];
  function btn(h, code) { return '<a class="hk-b" data-hk="' + code + '" target="_blank" rel="noopener">' + ICON + '<span></span></a>'; }
  function place() {
    P.bands.forEach(function (h) {
      var old = document.querySelector('.hk[data-c="' + h.c + '"]'), at = document.querySelector(h.at); if (!at) return;
      if (old) { if (!h.pos && old.previousElementSibling !== at) at.insertAdjacentElement('afterend', old); return; } // 换语言时工序会重画，跟着搬回去
      var d = document.createElement('aside'); d.className = 'hk' + (P.wide ? '' : ' in'); d.dataset.c = h.c;
      d.innerHTML = '<div class="hk-w"><div><p class="hk-t"></p><p class="hk-p"></p></div>' + btn(h, h.c) + '</div>';
      at.insertAdjacentElement(h.pos || 'afterend', d); made.push([d, h]);
    });
    made = made.filter(function (m) { return m[0].isConnected; });
    words();
  }
  function words() {
    made.forEach(function (m) {
      var d = m[0], h = m[1], v = vars();
      d.querySelector('.hk-t').textContent = t(h.t, v); d.querySelector('.hk-p').textContent = t(h.p, v);
      var a = d.querySelector('.hk-b'); a.querySelector('span').textContent = t(h.b, v); a.href = link(h.m, h.c);
    });
    (P.text || []).forEach(function (x) { document.querySelectorAll(x[0]).forEach(function (e) { e.textContent = t(x[1], vars()); }); });
    if (bar) say();
  }
  // 提醒条：滑过一半，或电脑上鼠标移向关闭按钮时出现。一次到访只出现一次，关了就不再来；小猫在的时候不出来，不叠在一起
  var bar = null, seenQuote = false, ready = false, KEY = 'houzy-hook-bar';
  function once() { try { if (sessionStorage.getItem(KEY)) return false; sessionStorage.setItem(KEY, '1'); } catch (e) { /* 无痕模式 */ } return true; }
  function say() {
    var r = P.bar, q = seenQuote && r.b2 && document.getElementById('hp-wa3');
    bar.querySelector('p').textContent = t(q ? r.t2 : r.t); var a = bar.querySelector('.hk-b'); a.querySelector('span').textContent = t(q ? r.b2 : r.b);
    if (r.jump && !q) { a.href = r.jump; a.removeAttribute('target'); a.classList.add('go'); }
    else { a.target = '_blank'; a.classList.remove('go'); a.href = q ? q.href : link(r.m, '8'); if (q) { a.href = q.href.replace(/%0A%5B(?:(?!%5D).)*%5D/, ''); } }
    bar.querySelector('button').setAttribute('aria-label', t(CLOSE)); bar.setAttribute('aria-label', t(r.t));
  }
  function hit() { // 屏幕上已经有别的钩子或按钮时先不出来
    return [].some.call(document.querySelectorAll('.hk .hk-b,#hp-wa3,#hp-wa2,.hz-m.in,.end a,.c-close a'), function (e) { var r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; });
  }
  function remind() {
    if (bar || !ready || hit() || !once()) return; removeEventListener('scroll', half); document.removeEventListener('mouseout', leave);
    bar = document.createElement('aside'); bar.className = 'hk-bar'; bar.innerHTML = '<p></p>' + btn(P.bar, '8') + '<button type="button">×</button>';
    document.body.appendChild(bar); say(); document.documentElement.classList.add('hk-on');
    var off = function () { bar.classList.remove('on'); document.documentElement.classList.remove('hk-on'); var b = bar; setTimeout(function () { b.remove(); }, 400); };
    bar.querySelector('button').onclick = off; bar.querySelector('.hk-b').addEventListener('click', function () { setTimeout(off, 50); });
    requestAnimationFrame(function () { requestAnimationFrame(function () { bar.classList.add('on'); }); });
  }
  function half() { if (scrollY + innerHeight > document.documentElement.scrollHeight * .55) remind(); }
  function leave(e) { if (!e.relatedTarget && e.clientY <= 0) remind(); }
  setTimeout(function () { ready = true; }, 9000);
  addEventListener('scroll', half, { passive: true }); document.addEventListener('mouseout', leave);
  var q = document.getElementById('hp-pz');
  if (q && window.IntersectionObserver) new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) seenQuote = true; }).observe(q);

  place();
  new MutationObserver(function () { // 换语言：点过的按钮先还原，下次点再写成新的语言
    document.querySelectorAll('a').forEach(function (a) { if (a._tag && a.href.indexOf(a._tag) === 0) a.href = a._raw; }); place();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  var names = document.getElementById('names'); if (names) new MutationObserver(words).observe(names, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
  var ch = document.getElementById('chapters'); if (ch) new MutationObserver(place).observe(ch, { childList: true });
  if (document.readyState !== 'complete') addEventListener('load', words);
})();
