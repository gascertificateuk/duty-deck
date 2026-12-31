/* Checked code lists for products that Bangladeshi importers bring in often.
   For one product: every code it can lawfully fall under, usual one first, each
   with the fact about the goods that must be true for that code. A cheaper code
   without its fact is a misdeclaration, so no line goes in without one.
   Codes are lines of the 2026-27 tariff (the tests check that each exists).
   A 1 at the end marks other goods that go by a similar name (a spare part, a
   different machine): shown last, and never offered as the lower-tax choice.
   The names are matched like the trade names in js/hs-search.js. */
export const GUIDE = [
  // plastics in primary form (subheading note 1 to chapter 39: "poly" means 95% or more of that monomer)
  ['lldpe|linear low density polyethylene|এলএলডিপিই', [
    ['3901.10.00', 'Ethylene is 95% or more of the weight, and the density is below 0.94', 'ওজনের ৯৫% বা বেশি ইথিলিন, আর ঘনত্ব ০.৯৪ এর কম'],
    ['3901.40.00', 'Ethylene is below 95%, the rest is butene, hexene or octene, and the density is below 0.94', 'ইথিলিন ৯৫% এর কম, বাকিটা বিউটিন, হেক্সিন বা অক্টিন, আর ঘনত্ব ০.৯৪ এর কম'],
    ['3901.20.00', 'It is HDPE: the density is 0.94 or more', 'এটি এইচডিপিই: ঘনত্ব ০.৯৪ বা বেশি', 1]]],
  ['ldpe|low density polyethylene|এলডিপিই', [
    ['3901.10.00', 'It is polyethylene with a density below 0.94', 'এটি পলিইথিলিন, ঘনত্ব ০.৯৪ এর কম'],
    ['3901.40.00', 'It is a copolymer with butene, hexene or octene, and ethylene is below 95%', 'এটি বিউটিন, হেক্সিন বা অক্টিনের কোপলিমার, ইথিলিন ৯৫% এর কম'],
    ['3901.30.00', 'It is EVA, a copolymer with vinyl acetate', 'এটি ইভিএ, ভিনাইল অ্যাসিটেটের কোপলিমার', 1],
    ['3901.20.00', 'It is HDPE: the density is 0.94 or more', 'এটি এইচডিপিই: ঘনত্ব ০.৯৪ বা বেশি', 1]]],
  ['hdpe|high density polyethylene|এইচডিপিই', [
    ['3901.20.00', 'It is polyethylene with a density of 0.94 or more, and ethylene is 95% or more', 'এটি পলিইথিলিন, ঘনত্ব ০.৯৪ বা বেশি, আর ইথিলিন ৯৫% বা বেশি'],
    ['3901.90.00', 'It is a copolymer with a density of 0.94 or more, and ethylene is below 95%', 'এটি কোপলিমার, ঘনত্ব ০.৯৪ বা বেশি, আর ইথিলিন ৯৫% এর কম'],
    ['3901.10.00', 'It is LDPE or LLDPE: the density is below 0.94', 'এটি এলডিপিই বা এলএলডিপিই: ঘনত্ব ০.৯৪ এর কম', 1]]],
  ['pp granules|pp resin|polypropylene granules|polypropylene resin|polypropylene homopolymer|polypropylene copolymer|পিপি দানা', [
    ['3902.10.00', 'It is a homopolymer, or propylene is 95% or more of the weight', 'এটি হোমোপলিমার, বা ওজনের ৯৫% বা বেশি প্রোপিলিন'],
    ['3902.30.00', 'It is a copolymer, and propylene is below 95% of the weight', 'এটি কোপলিমার, প্রোপিলিন ওজনের ৯৫% এর কম'],
    ['3902.90.00', 'It is a polymer of another olefin, not of propylene', 'এটি অন্য ওলেফিনের পলিমার, প্রোপিলিনের নয়', 1]]],
  ['pvc resin|pvc granules|pvc compound|পিভিসি রেজিন|পিভিসি দানা', [
    ['3904.10.00', 'It is pure PVC resin, not mixed with anything', 'এটি খাঁটি পিভিসি রেজিন, কিছু মেশানো নেই'],
    ['3904.22.00', 'It is a PVC compound with plasticiser (soft)', 'এটি প্লাস্টিসাইজার মেশানো নরম পিভিসি কম্পাউন্ড'],
    ['3904.21.00', 'It is a PVC compound without plasticiser (rigid)', 'এটি প্লাস্টিসাইজার ছাড়া শক্ত পিভিসি কম্পাউন্ড']]],
  ['pet resin|pet chips|pet granules|polyester chips|পেট রেজিন|পেট চিপস', [
    ['3907.61.00', 'Its viscosity number is 78 ml/g or higher, such as bottle grade', 'ভিসকোসিটি নম্বর ৭৮ মিলি/গ্রাম বা বেশি, যেমন বোতল গ্রেড'],
    ['3907.69.00', 'Its viscosity number is below 78 ml/g, such as fibre grade', 'ভিসকোসিটি নম্বর ৭৮ মিলি/গ্রাম এর কম, যেমন ফাইবার গ্রেড'],
    ['3907.99.00', 'It is another saturated polyester, such as PBT', 'এটি অন্য স্যাচুরেটেড পলিয়েস্টার, যেমন পিবিটি', 1]]],
  // electronics
  ['power bank|powerbank|পাওয়ার ব্যাংক', [
    ['8507.80.10', 'It is a finished power bank for charging phones', 'এটি মোবাইল চার্জ দেওয়ার তৈরি পাওয়ার ব্যাংক'],
    ['8507.60.00', 'It is a lithium-ion cell or battery pack, not a finished power bank', 'এটি শুধু লিথিয়াম-আয়ন সেল বা ব্যাটারি প্যাক, তৈরি পাওয়ার ব্যাংক নয়', 1]]],
  ['smart watch|smartwatch|স্মার্ট ওয়াচ|স্মার্টওয়াচ|স্মার্ট ঘড়ি', [
    ['8517.62.70', 'It connects to a phone or network by Bluetooth, WiFi or SIM', 'ব্লুটুথ, ওয়াইফাই বা সিম দিয়ে ফোন বা নেটওয়ার্কে যুক্ত হয়'],
    ['9102.12.00', 'It is a digital wrist watch with no wireless connection', 'এটি সাধারণ ডিজিটাল হাতঘড়ি, কোনো ওয়্যারলেস সংযোগ নেই', 1],
    ['9102.11.90', 'It is a battery watch with hands and no wireless connection', 'এটি কাঁটাওয়ালা ব্যাটারি ঘড়ি, কোনো ওয়্যারলেস সংযোগ নেই', 1]]],
  ['mobile charger|phone charger|wall charger|usb charger|charger|power adapter|adapter|fast charger|চার্জার|মোবাইল চার্জার|অ্যাডাপ্টার', [
    ['8504.40.90', 'Its rating is 10 VA or more, such as an 18W or 20W fast charger', 'রেটিং ১০ ভিএ বা বেশি, যেমন ১৮ বা ২০ ওয়াট ফাস্ট চার্জার'],
    ['8504.40.10', 'It is a battery charger rated below 10 VA, such as 5V 1A', 'এটি ১০ ভিএ এর কম রেটিংয়ের ব্যাটারি চার্জার, যেমন ৫ ভোল্ট ১ অ্যাম্পিয়ার'],
    ['8504.40.50', 'It is a charger for electric vehicles', 'এটি বৈদ্যুতিক গাড়ির চার্জার', 1]]],
  ['ups|ips|আইপিএস|ইউপিএস', [
    ['8504.40.20', 'It is a UPS or IPS of up to 2,000 VA', 'এটি ২,০০০ ভিএ পর্যন্ত ইউপিএস বা আইপিএস'],
    ['8504.40.90', 'Its capacity is above 2,000 VA', 'এর ক্ষমতা ২,০০০ ভিএ এর বেশি']]],
  ['inverter|solar inverter|ইনভার্টার|সোলার ইনভার্টার', [
    ['8504.40.40', 'It is an inverter for solar panels', 'এটি সোলার প্যানেলের ইনভার্টার'],
    ['8504.40.20', 'It is an IPS of up to 2,000 VA, not for solar', 'এটি ২,০০০ ভিএ পর্যন্ত আইপিএস, সোলারের নয়'],
    ['8504.40.90', 'It is another inverter, such as a motor drive', 'এটি অন্য ইনভার্টার, যেমন মোটর ড্রাইভ']]],
  ['voltage stabilizer|stabilizer|স্ট্যাবিলাইজার', [
    ['8504.40.30', 'It is a voltage stabilizer of up to 2,000 VA', 'এটি ২,০০০ ভিএ পর্যন্ত ভোল্টেজ স্ট্যাবিলাইজার'],
    ['8504.40.90', 'Its capacity is above 2,000 VA', 'এর ক্ষমতা ২,০০০ ভিএ এর বেশি']]],
  ['data cable|usb cable|charging cable|hdmi cable|network cable|cable|ডাটা ক্যাবল|ক্যাবল|চার্জিং ক্যাবল', [
    ['8544.42.00', 'It has connectors fitted at the end, such as USB or HDMI', 'মাথায় কানেক্টর লাগানো আছে, যেমন ইউএসবি বা এইচডিএমআই'],
    ['8544.49.00', 'It comes as wire in rolls with no connectors, up to 1,000 V', 'রোল আকারে তার, কানেক্টর নেই, ১,০০০ ভোল্ট পর্যন্ত']]],
  ['bluetooth speaker|speaker|sound box|স্পিকার|সাউন্ড বক্স', [
    ['8518.21.00', 'One speaker unit inside the box', 'বক্সের ভেতরে একটি স্পিকার ইউনিট'],
    ['8518.22.00', 'Two or more speaker units inside the same box', 'একই বক্সে দুই বা বেশি স্পিকার ইউনিট'],
    ['8518.50.00', 'It is a sound set with microphone, amplifier and speaker together', 'মাইক্রোফোন, অ্যামপ্লিফায়ার ও স্পিকার একসঙ্গে সাউন্ড সেট', 1],
    ['8519.81.20', 'It plays music by itself from a memory card or USB drive', 'মেমোরি কার্ড বা পেনড্রাইভ থেকে নিজেই গান বাজায়'],
    ['8518.29.00', 'It is a bare speaker unit without a box', 'বক্স ছাড়া শুধু স্পিকার ইউনিট', 1]]],
  ['router|wifi router|modem|network switch|access point|রাউটার|মডেম', [
    ['8517.62.30', 'It is a router, modem, hub or network switch', 'এটি রাউটার, মডেম, হাব বা নেটওয়ার্ক সুইচ'],
    ['8517.62.50', 'It is a WiFi access point, LAN card or network security device', 'এটি ওয়াইফাই অ্যাক্সেস পয়েন্ট, ল্যান কার্ড বা নেটওয়ার্ক সিকিউরিটি ডিভাইস'],
    ['8517.62.90', 'It is another wireless device, such as a Bluetooth receiver', 'এটি অন্য ওয়্যারলেস ডিভাইস, যেমন ব্লুটুথ রিসিভার', 1]]],
  ['mobile display|phone display|mobile lcd|lcd display|মোবাইল ডিসপ্লে|ডিসপ্লে', [
    ['8524.91.00', 'It is an LCD module with its driver or touch part', 'এটি এলসিডি মডিউল, ড্রাইভার বা টাচ অংশসহ'],
    ['8524.92.00', 'It is an OLED or AMOLED module with its driver or touch part', 'এটি ওএলইডি বা অ্যামোলেড মডিউল, ড্রাইভার বা টাচ অংশসহ'],
    ['8524.11.90', 'It is a bare LCD panel without drivers or control circuits', 'এটি ড্রাইভার বা কন্ট্রোল সার্কিট ছাড়া শুধু এলসিডি প্যানেল'],
    ['8517.79.00', 'It is another phone part, such as a back cover or charging port', 'এটি ফোনের অন্য যন্ত্রাংশ, যেমন ব্যাক কভার বা চার্জিং পোর্ট', 1]]],
  ['phone case|mobile cover|phone cover|mobile case|mobile phone cover|back cover|মোবাইল কভার|ফোন কভার', [
    ['3926.90.99', 'It is a shell of silicone, TPU or hard plastic', 'সিলিকন, টিপিইউ বা শক্ত প্লাস্টিকের কভার'],
    ['4202.32.00', 'It is a wallet type pouch covered with plastic sheet or cloth', 'প্লাস্টিক শিট বা কাপড়ে মোড়ানো ওয়ালেট ধরনের কভার'],
    ['4202.31.00', 'It is a wallet type pouch covered with leather', 'চামড়ায় মোড়ানো ওয়ালেট ধরনের কভার'],
    ['8517.79.00', 'It is the phone\'s own back panel or housing, a repair part', 'এটি ফোনের নিজের ব্যাক প্যানেল বা হাউজিং, মেরামতের যন্ত্রাংশ', 1]]],
  ['screen protector|glass protector|tempered glass protector|গ্লাস প্রটেক্টর|স্ক্রিন প্রটেক্টর', [
    ['7007.19.90', 'It is made of tempered glass', 'টেম্পারড কাচের তৈরি'],
    ['3919.90.99', 'It is self-adhesive plastic film, such as PET, TPU or hydrogel', 'আঠাযুক্ত প্লাস্টিক ফিল্ম, যেমন পিইটি, টিপিইউ বা হাইড্রোজেল']]],
  ['computer monitor|monitor|মনিটর', [
    ['8528.52.10', 'It is a computer monitor of up to 30 inches', 'এটি ৩০ ইঞ্চি পর্যন্ত কম্পিউটার মনিটর'],
    ['8528.52.90', 'It is a computer monitor larger than 30 inches', 'এটি ৩০ ইঞ্চির বড় কম্পিউটার মনিটর'],
    ['8528.59.00', 'It is not made for a computer, such as a CCTV or video monitor', 'কম্পিউটারের জন্য নয়, যেমন সিসিটিভি বা ভিডিও মনিটর'],
    ['8528.72.00', 'It has a TV tuner', 'এতে টিভি টিউনার আছে', 1]]],
  ['pen drive|pendrive|usb flash drive|memory card|flash drive|ssd|solid state drive|পেনড্রাইভ|মেমোরি কার্ড', [
    ['8523.51.10', 'It is an empty memory card or flash drive', 'এটি খালি মেমোরি কার্ড বা পেনড্রাইভ'],
    ['8523.51.90', 'It is another flash storage device, such as an SSD', 'এটি অন্য ফ্ল্যাশ স্টোরেজ, যেমন এসএসডি'],
    ['8471.70.00', 'It is a hard disk or another drive with moving parts', 'এটি হার্ড ডিস্ক বা ঘূর্ণায়মান অংশের ড্রাইভ']]],
  ['remote control|রিমোট|রিমোট কন্ট্রোল', [
    ['8543.70.10', 'It is an infrared remote, such as for a TV or AC', 'এটি ইনফ্রারেড রিমোট, যেমন টিভি বা এসির'],
    ['8526.92.00', 'It works by radio signal, such as RF or 2.4 GHz', 'এটি রেডিও সিগন্যালে চলে, যেমন আরএফ বা ২.৪ গিগাহার্টজ']]],
  ['drone|ড্রোন', [
    ['8806.22.00', 'It is a remote-controlled drone above 250 g and up to 7 kg', 'রিমোট চালিত ড্রোন, ২৫০ গ্রামের বেশি ও ৭ কেজি পর্যন্ত'],
    ['8806.21.00', 'It is a remote-controlled drone of up to 250 g', 'রিমোট চালিত ড্রোন, ২৫০ গ্রাম পর্যন্ত'],
    ['9503.00.90', 'It is a flying toy made only for play', 'এটি শুধু খেলার জন্য তৈরি উড়ন্ত খেলনা', 1]]],
  ['toner|toner cartridge|printer cartridge|ink cartridge|printer ink|টোনার', [
    ['8443.99.10', 'It is a complete toner or ink cartridge for a computer printer', 'এটি কম্পিউটার প্রিন্টারের সম্পূর্ণ টোনার বা কালির কার্ট্রিজ'],
    ['3707.90.00', 'It is loose toner powder', 'এটি খোলা টোনার পাউডার', 1],
    ['3215.90.10', 'It is refill ink for injecting into cartridges', 'এটি কার্ট্রিজে ইনজেক্ট করার রিফিল কালি', 1]]],
  // lighting
  ['led bulb|led lamp|led light bulb|এলইডি বাল্ব|এলইডি বাতি', [
    ['8539.52.00', 'It is a bulb with a cap (E27, B22) that fits a holder', 'হোল্ডারে লাগানোর ক্যাপসহ (E27, B22) বাল্ব'],
    ['8539.51.00', 'It is an LED module: chips on a board, no cap', 'এটি এলইডি মডিউল: বোর্ডে চিপ, ক্যাপ নেই', 1],
    ['9405.42.00', 'It is a complete light with its own housing, not a bulb', 'এটি নিজস্ব বডিসহ সম্পূর্ণ লাইট, বাল্ব নয়', 1]]],
  ['led panel light|led ceiling panel light|led downlight|led ceiling light|ceiling light|led wall light|এলইডি প্যানেল লাইট|সিলিং লাইট', [
    ['9405.11.00', 'It is a complete light fixed to a ceiling or wall', 'এটি সিলিং বা দেয়ালে লাগানোর সম্পূর্ণ লাইট'],
    ['9405.41.10', 'It is a complete light that runs on its own solar panel', 'এটি নিজস্ব সোলার প্যানেলে চলা সম্পূর্ণ লাইট', 1],
    ['8539.51.00', 'It is only the LED module, without housing and fixing parts', 'এটি শুধু এলইডি মডিউল, বডি ও ফিটিং ছাড়া', 1]]],
  ['led tube light|led tube|tube light|টিউব লাইট', [
    ['8539.52.00', 'It is only the tube with end caps, to fit a holder', 'হোল্ডারে লাগানোর ক্যাপসহ শুধু টিউব'],
    ['9405.11.00', 'It is a tube with its fixture, fixed to a ceiling or wall', 'ফিটিংসহ টিউব, সিলিং বা দেয়ালে লাগানোর']]],
  ['led flood light|led street light|flood light|street light|high bay light|solar light|solar street light|ফ্লাড লাইট|স্ট্রিট লাইট|সোলার লাইট', [
    ['9405.42.00', 'It is a complete LED light that runs on mains power', 'এটি বিদ্যুৎ লাইনে চলা সম্পূর্ণ এলইডি লাইট'],
    ['9405.41.10', 'It is a complete light that runs on its own solar panel', 'এটি নিজস্ব সোলার প্যানেলে চলা সম্পূর্ণ লাইট', 1],
    ['8539.51.00', 'It is only the LED module, without housing', 'এটি শুধু এলইডি মডিউল, বডি ছাড়া', 1]]],
  ['led strip|led strip light|rope light|এলইডি স্ট্রিপ', [
    ['8539.51.00', 'It is a bare strip in rolls, with no plug or controller', 'রোল আকারে শুধু স্ট্রিপ, প্লাগ বা কন্ট্রোলার নেই'],
    ['9405.42.00', 'It is a finished light set with plug or controller', 'প্লাগ বা কন্ট্রোলারসহ তৈরি লাইট সেট'],
    ['9405.31.00', 'It is a decoration light set of the Christmas tree kind', 'এটি ক্রিসমাস ট্রি ধরনের সাজসজ্জার লাইট সেট']]],
  ['table lamp|desk lamp|টেবিল ল্যাম্প', [
    ['9405.21.00', 'Its light source is LED only', 'এর আলোর উৎস শুধু এলইডি'],
    ['9405.29.00', 'It takes another kind of bulb', 'এতে অন্য ধরনের বাল্ব লাগে'],
    ['8513.10.90', 'It is a hand lamp that works on its own battery', 'এটি নিজস্ব ব্যাটারিতে চলা হাতবাতি', 1]]],
  ['torch|flashlight|torch light|headlamp|টর্চ|টর্চ লাইট', [
    ['8513.10.90', 'It works on its own battery', 'নিজস্ব ব্যাটারিতে চলে'],
    ['8513.10.10', 'It charges only by solar, with no socket for electric charging', 'শুধু সোলারে চার্জ হয়, বিদ্যুতে চার্জের ব্যবস্থা নেই']]],
  ['car led light|car headlight|headlight|tail light|car led bulb|fog light|গাড়ির লাইট|হেডলাইট', [
    ['8512.20.00', 'It is a complete light unit for a motor vehicle', 'এটি গাড়ির সম্পূর্ণ লাইট ইউনিট'],
    ['8539.52.00', 'It is only the replaceable LED bulb', 'এটি শুধু বদলানোর এলইডি বাল্ব', 1]]],
  // home appliances
  ['rice cooker|electric rice cooker|রাইস কুকার', [
    ['8516.60.00', 'It is an electric rice cooker', 'এটি বৈদ্যুতিক রাইস কুকার'],
    ['8516.79.90', 'It is a steamer or egg boiler, not a rice cooker', 'এটি স্টিমার বা এগ বয়লার, রাইস কুকার নয়', 1],
    ['8516.90.00', 'It is a spare part, such as the inner pot or heating plate', 'এটি যন্ত্রাংশ, যেমন ভেতরের পাত্র বা হিটিং প্লেট', 1]]],
  ['gas stove|gas burner|gas cooker|গ্যাসের চুলা|চুলা|গ্যাস স্টোভ', [
    ['7321.11.00', 'It is a steel or iron stove that burns gas (a glass top is fine)', 'এটি গ্যাসে চলা স্টিল বা লোহার চুলা (গ্লাস টপ হলেও)'],
    ['8516.60.00', 'It is an electric or induction cooker', 'এটি বৈদ্যুতিক বা ইন্ডাকশন চুলা', 1],
    ['7321.90.00', 'It is a spare part, such as a burner head or pan support', 'এটি যন্ত্রাংশ, যেমন বার্নার হেড বা স্ট্যান্ড', 1]]],
  ['electric kettle|কেটলি|ইলেকট্রিক কেটলি', [
    ['8516.79.90', 'It is a portable electric kettle', 'এটি বহনযোগ্য বৈদ্যুতিক কেটলি'],
    ['8516.71.00', 'It is a coffee or tea maker', 'এটি কফি বা চা মেকার', 1],
    ['8516.10.90', 'It is a geyser or an immersion heater', 'এটি গিজার বা ইমারশন হিটার', 1]]],
  ['geyser|water heater|গিজার|ওয়াটার হিটার', [
    ['8516.10.90', 'It heats water by electricity', 'বিদ্যুতে পানি গরম করে'],
    ['8516.10.10', 'It is a solar and electric heater with an insulated tank', 'সোলার ও বৈদ্যুতিক হিটার, ইনসুলেটেড ট্যাংকসহ'],
    ['8419.11.00', 'It heats water by gas', 'গ্যাসে পানি গরম করে'],
    ['8419.12.00', 'It heats water by solar only', 'শুধু সোলারে পানি গরম করে']]],
  ['ceiling fan|table fan|electric fan|fan|rechargeable fan|exhaust fan|ফ্যান|পাখা|চার্জার ফ্যান', [
    ['8414.51.00', 'It is a table, wall, stand or ceiling fan with a motor up to 125 W', 'টেবিল, দেয়াল, স্ট্যান্ড বা সিলিং ফ্যান, মোটর ১২৫ ওয়াট পর্যন্ত'],
    ['8414.59.90', 'Its motor is above 125 W, or it is a cooling fan for equipment', 'মোটর ১২৫ ওয়াটের বেশি, বা যন্ত্র ঠান্ডা রাখার ফ্যান'],
    ['8414.59.10', 'It is an exhaust fan with a blade of 24 inches or more', 'এটি ২৪ ইঞ্চি বা বড় ব্লেডের এক্সহস্ট ফ্যান'],
    ['8414.90.10', 'It is a fan part, not a complete fan', 'এটি ফ্যানের যন্ত্রাংশ, সম্পূর্ণ ফ্যান নয়', 1]]],
  ['air conditioner|ac|split ac|এসি|এয়ার কন্ডিশনার', [
    ['8415.10.90', 'It is a wall, window or split AC of up to 90,000 BTU', 'ওয়াল, উইন্ডো বা স্প্লিট এসি, ৯০,০০০ বিটিইউ পর্যন্ত'],
    ['8415.10.20', 'Its capacity is above 90,000 and up to 200,000 BTU', 'ক্ষমতা ৯০,০০০ এর বেশি ও ২,০০,০০০ বিটিইউ পর্যন্ত'],
    ['8415.10.10', 'Its capacity is above 200,000 BTU', 'ক্ষমতা ২,০০,০০০ বিটিইউ এর বেশি'],
    ['8415.90.10', 'It is only the indoor or only the outdoor unit', 'এটি শুধু ইনডোর বা শুধু আউটডোর ইউনিট', 1]]],
  ['refrigerator|fridge|deep freezer|freezer|ফ্রিজ|রেফ্রিজারেটর|ডিপ ফ্রিজ', [
    ['8418.10.00', 'It is a fridge and freezer in one, with separate doors', 'ফ্রিজ ও ফ্রিজার একসঙ্গে, আলাদা দরজা'],
    ['8418.21.00', 'It is a household fridge with a compressor and one door', 'কম্প্রেসরসহ এক দরজার ঘরোয়া ফ্রিজ'],
    ['8418.30.00', 'It is a chest freezer of up to 800 litres', 'এটি ৮০০ লিটার পর্যন্ত চেস্ট ফ্রিজার'],
    ['8418.50.00', 'It is a display showcase or counter for shops', 'এটি দোকানের ডিসপ্লে শোকেস বা কাউন্টার']]],
  ['blender|juicer|mixer grinder|ব্লেন্ডার|জুসার', [
    ['8509.40.00', 'It is a household blender, grinder or juicer', 'এটি ঘরোয়া ব্লেন্ডার, গ্রাইন্ডার বা জুসার'],
    ['8438.60.00', 'It is an industrial machine for fruit, nuts or vegetables', 'এটি ফল, বাদাম বা সবজির শিল্প মেশিন', 1],
    ['8509.90.00', 'It is a spare part, such as the jar or blade', 'এটি যন্ত্রাংশ, যেমন জার বা ব্লেড', 1]]],
  ['trimmer|hair trimmer|hair clipper|shaver|electric shaver|ট্রিমার|শেভার', [
    ['8510.20.00', 'It cuts or trims hair', 'এটি চুল বা দাড়ি কাটে ও ছাঁটে'],
    ['8510.10.00', 'It is an electric shaver', 'এটি বৈদ্যুতিক শেভার'],
    ['8510.30.00', 'It removes hair from the root (epilator)', 'এটি গোড়া থেকে লোম তোলে (এপিলেটর)']]],
  ['electric iron|iron press|steam iron|ইস্ত্রি|আয়রন', [
    ['8516.40.90', 'It is a household electric iron', 'এটি ঘরোয়া বৈদ্যুতিক ইস্ত্রি'],
    ['8516.40.10', 'It is an industrial steam iron, as used in garment factories', 'এটি শিল্প কারখানার স্টিম আয়রন, যেমন গার্মেন্টসে ব্যবহৃত']]],
  ['mosquito bat|mosquito killer|mosquito racket|mosquito repellent|mosquito coil|মশার ব্যাট|মশার কয়েল', [
    ['8516.79.20', 'It is an electric bat that kills mosquitoes', 'এটি মশা মারার বৈদ্যুতিক ব্যাট'],
    ['8543.70.30', 'It is an electronic device that drives insects away', 'এটি পোকামাকড় তাড়ানোর ইলেকট্রনিক যন্ত্র'],
    ['3808.91.21', 'It is a coil, aerosol, liquid or cream repellent', 'এটি কয়েল, অ্যারোসল, লিকুইড বা ক্রিম রিপেলেন্ট']]],
  ['water purifier|water filter|পানির ফিল্টার|ওয়াটার পিউরিফায়ার', [
    ['8421.21.20', 'It is a complete purifier for home use', 'এটি ঘরে ব্যবহারের সম্পূর্ণ পিউরিফায়ার'],
    ['8421.21.92', 'It is an industrial water purifying machine', 'এটি শিল্প কারখানার পানি শোধন মেশিন', 1],
    ['8421.21.94', 'It is a carbon filter or a filter housing only', 'এটি শুধু কার্বন ফিল্টার বা ফিল্টার হাউজিং', 1],
    ['8421.29.10', 'It is a cartridge or membrane filter only', 'এটি শুধু কার্ট্রিজ বা মেমব্রেন ফিল্টার', 1]]],
  // kitchen and household
  ['water bottle|plastic water bottle|plastic bottle|bottle|পানির বোতল|প্লাস্টিকের বোতল|বোতল', [
    ['3924.10.00', 'It is a plastic bottle for drinking at home, school or office', 'ঘর, স্কুল বা অফিসে পান করার প্লাস্টিকের বোতল'],
    ['9617.00.00', 'It is a vacuum flask that keeps drinks hot or cold', 'এটি ভ্যাকুয়াম ফ্লাস্ক, গরম বা ঠান্ডা রাখে'],
    ['7323.93.00', 'It is a single-wall stainless steel bottle, no vacuum', 'এক স্তরের স্টেইনলেস স্টিলের বোতল, ভ্যাকুয়াম নেই'],
    ['3924.90.10', 'It is a baby feeding bottle', 'এটি শিশুর ফিডিং বোতল', 1],
    ['3923.30.90', 'It is an empty plastic bottle for packing goods', 'এটি পণ্য ভরার খালি প্লাস্টিকের বোতল', 1]]],
  ['vacuum flask|thermos|flask|thermal flask|ফ্লাস্ক', [
    ['9617.00.00', 'It has a vacuum layer that keeps drinks hot or cold', 'ভ্যাকুয়াম স্তর আছে, গরম বা ঠান্ডা রাখে'],
    ['7323.93.00', 'It is a single-wall stainless steel bottle, no vacuum', 'এক স্তরের স্টেইনলেস স্টিলের বোতল, ভ্যাকুয়াম নেই']]],
  ['cookware|non stick pan|frying pan|pressure cooker|cooking pot|ফ্রাই প্যান|প্রেশার কুকার|হাঁড়ি', [
    ['7615.10.10', 'It is made of aluminium', 'অ্যালুমিনিয়ামের তৈরি'],
    ['7323.93.00', 'It is made of stainless steel', 'স্টেইনলেস স্টিলের তৈরি'],
    ['7323.91.00', 'It is made of cast iron without enamel', 'এনামেল ছাড়া ঢালাই লোহার তৈরি'],
    ['8516.60.00', 'It is an electric cooker', 'এটি বৈদ্যুতিক কুকার', 1]]],
  ['crockery|dinner set|ceramic tableware|mug|cup|plate|প্লেট|সিরামিক প্লেট|মগ|ডিনার সেট', [
    ['6911.10.00', 'It is porcelain or bone china', 'পোর্সেলিন বা বোন চায়নার তৈরি'],
    ['6912.00.00', 'It is another ceramic, such as stoneware', 'অন্য সিরামিকের তৈরি, যেমন স্টোনওয়্যার'],
    ['3924.10.00', 'It is melamine or another plastic', 'মেলামাইন বা অন্য প্লাস্টিকের তৈরি'],
    ['7013.49.00', 'It is glass, for the table or kitchen, not for drinking', 'কাচের তৈরি, টেবিল বা রান্নাঘরের, পান করার গ্লাস নয়'],
    ['7323.93.00', 'It is stainless steel', 'স্টেইনলেস স্টিলের তৈরি']]],
  ['phone holder|mobile holder|phone stand|mobile stand|মোবাইল স্ট্যান্ড|মোবাইল হোল্ডার', [
    ['3926.90.99', 'It is mainly plastic', 'মূলত প্লাস্টিকের তৈরি'],
    ['7326.90.90', 'It is mainly iron or steel', 'মূলত লোহা বা স্টিলের তৈরি'],
    ['7616.99.00', 'It is mainly aluminium', 'মূলত অ্যালুমিনিয়ামের তৈরি'],
    ['9620.00.00', 'It is a tripod, monopod or selfie stick', 'এটি ট্রাইপড, মনোপড বা সেলফি স্টিক', 1]]],
  ['mattress|ম্যাট্রেস', [
    ['9404.21.00', 'It is foam, rubber or cellular plastic', 'ফোম, রাবার বা সেলুলার প্লাস্টিকের তৈরি'],
    ['9404.29.00', 'It is filled with springs, cotton or coir', 'স্প্রিং, তুলা বা নারকেলের ছোবড়ায় ভরা']]],
  ['steel almirah|steel almari|metal almirah|steel cabinet|file cabinet|filing cabinet|steel cupboard|steel locker|steel wardrobe|স্টিল আলমারি|স্টিলের আলমারি|ফাইল কেবিনেট', [
    ['9403.20.90', 'It is metal furniture for the home or general use', 'এটি বাসা বা সাধারণ ব্যবহারের ধাতব ফার্নিচার'],
    ['9403.10.00', 'It is metal furniture of a kind used in offices, such as a file cabinet', 'এটি অফিসে ব্যবহারের ধরনের ধাতব ফার্নিচার, যেমন ফাইল কেবিনেট'],
    ['8303.00.00', 'It is an armoured or reinforced safe or strong-box', 'এটি আর্মার্ড বা মজবুত সেফ বা স্ট্রং বক্স', 1],
    ['9403.99.00', 'It is a furniture part, such as a door or shelf', 'এটি ফার্নিচারের যন্ত্রাংশ, যেমন দরজা বা তাক', 1]]],
  ['wooden furniture|wooden wardrobe|wooden almirah|wooden cabinet|wooden bed|wooden table|কাঠের ফার্নিচার|কাঠের আলমারি|কাঠের খাট', [
    ['9403.50.00', 'It is wooden bedroom furniture, such as a bed or wardrobe', 'এটি কাঠের বেডরুমের ফার্নিচার, যেমন খাট বা আলমারি'],
    ['9403.60.90', 'It is wooden furniture for another room, such as a dining table', 'এটি অন্য ঘরের কাঠের ফার্নিচার, যেমন ডাইনিং টেবিল'],
    ['9403.30.00', 'It is wooden furniture of a kind used in offices', 'এটি অফিসে ব্যবহারের ধরনের কাঠের ফার্নিচার'],
    ['9403.40.00', 'It is wooden kitchen furniture', 'এটি কাঠের রান্নাঘরের ফার্নিচার'],
    ['9403.91.00', 'It is a wooden furniture part', 'এটি কাঠের ফার্নিচারের যন্ত্রাংশ', 1]]],
  ['office chair|revolving chair|chair|চেয়ার|অফিস চেয়ার', [
    ['9401.39.00', 'It turns and its height adjusts', 'ঘোরে এবং উচ্চতা কমানো বাড়ানো যায়'],
    ['9401.71.00', 'It is fixed, with a metal frame and padded seat', 'স্থির চেয়ার, ধাতব ফ্রেম ও গদিযুক্ত'],
    ['9401.80.00', 'It is fixed and made of plastic', 'স্থির চেয়ার, প্লাস্টিকের তৈরি'],
    ['9402.10.00', 'It is a barber or dentist chair', 'এটি সেলুন বা ডেন্টিস্টের চেয়ার', 1],
    ['9401.99.00', 'It is a chair part, such as a base or armrest', 'এটি চেয়ারের যন্ত্রাংশ, যেমন বেস বা হাতল', 1]]],
  ['ceramic tiles|floor tiles|wall tiles|tiles|টাইলস', [
    ['6907.21.00', 'Water absorption is up to 0.5% (porcelain or vitrified)', 'পানি শোষণ ০.৫% পর্যন্ত (পোর্সেলিন বা ভিট্রিফাইড)'],
    ['6907.22.00', 'Water absorption is above 0.5% and up to 10%', 'পানি শোষণ ০.৫% এর বেশি ও ১০% পর্যন্ত'],
    ['6907.23.00', 'Water absorption is above 10%, as in most wall tiles', 'পানি শোষণ ১০% এর বেশি, যেমন বেশির ভাগ ওয়াল টাইলস']]],
  ['water tap|faucet|bathroom tap|valve|পানির কল|ভালভ', [
    ['8481.80.29', 'Its inner diameter is up to 1 inch', 'ভেতরের ব্যাস ১ ইঞ্চি পর্যন্ত'],
    ['8481.80.90', 'Its inner diameter is above 1 inch', 'ভেতরের ব্যাস ১ ইঞ্চির বেশি'],
    ['8481.80.21', 'It is a hand diaphragm valve of up to 1 inch', 'এটি ১ ইঞ্চি পর্যন্ত হ্যান্ড ডায়াফ্রাম ভালভ']]],
  // bags, shoes, clothes
  ['school bag|backpack|travel bag|ব্যাগ|স্কুল ব্যাগ|ব্যাকপ্যাক', [
    ['4202.92.00', 'It is a backpack or travel bag of cloth or plastic sheet', 'কাপড় বা প্লাস্টিক শিটের ব্যাকপ্যাক বা ট্রাভেল ব্যাগ'],
    ['4202.12.00', 'It is a suitcase, trolley, briefcase or school satchel', 'এটি স্যুটকেস, ট্রলি, ব্রিফকেস বা স্কুল স্যাচেল'],
    ['4202.91.00', 'Its outer side is leather', 'বাইরের দিক চামড়ার']]],
  ['handbag|ladies bag|purse|হ্যান্ডব্যাগ|ভ্যানিটি ব্যাগ|লেডিস ব্যাগ', [
    ['4202.22.00', 'Its outer side is cloth or plastic sheet (PU, PVC)', 'বাইরের দিক কাপড় বা প্লাস্টিক শিটের (পিইউ, পিভিসি)'],
    ['4202.21.00', 'Its outer side is leather', 'বাইরের দিক চামড়ার'],
    ['4202.92.00', 'It is a shopping, sports or travel bag', 'এটি শপিং, স্পোর্টস বা ট্রাভেল ব্যাগ']]],
  ['three piece|3 piece dress|unstitched three piece|salwar kameez|shalwar kameez|থ্রি পিস|সালোয়ার কামিজ', [
    ['5208.52.00', 'Not sewn: printed cotton (85% or more), plain weave, 100 to 200 g/m²', 'সেলাই ছাড়া: প্রিন্টেড কটন (৮৫% বা বেশি), প্লেইন উইভ, ১০০ থেকে ২০০ গ্রাম/মি²'],
    ['5407.54.00', 'Not sewn: printed, 85% or more textured polyester filament', 'সেলাই ছাড়া: প্রিন্টেড, ৮৫% বা বেশি টেক্সচার্ড পলিয়েস্টার ফিলামেন্ট'],
    ['5810.91.00', 'Not sewn: embroidered cotton cloth', 'সেলাই ছাড়া: এমব্রয়ডারি করা কটন কাপড়'],
    ['6204.22.00', 'Sewn cotton set, sold as one matching ensemble', 'সেলাই করা কটন সেট, একসঙ্গে মিলিয়ে বিক্রি হয়'],
    ['6204.23.00', 'Sewn synthetic set, sold as one matching ensemble', 'সেলাই করা সিনথেটিক সেট, একসঙ্গে মিলিয়ে বিক্রি হয়']]],
  ['t shirt|tshirt|cotton t shirt|polo shirt|টি শার্ট|গেঞ্জি|পোলো শার্ট', [
    ['6109.10.00', 'It is a knitted cotton T-shirt without a collar', 'নিট কটন টি-শার্ট, কলার ছাড়া'],
    ['6109.90.00', 'It is a knitted T-shirt mainly of polyester or other fibre', 'নিট টি-শার্ট, মূলত পলিয়েস্টার বা অন্য ফাইবারের'],
    ['6105.10.00', 'It is a men\'s knitted cotton shirt with a collar (polo)', 'পুরুষদের নিট কটন শার্ট, কলারসহ (পোলো)'],
    ['6111.20.00', 'It is a knitted cotton garment for babies up to 86 cm tall', '৮৬ সেমি পর্যন্ত উচ্চতার শিশুর নিট কটন পোশাক', 1]]],
  ['shoes|shoe|sneakers|sports shoes|running shoes|জুতা|কেডস', [
    ['6404.11.00', 'It is a sports shoe with a cloth upper and rubber or plastic sole', 'স্পোর্টস জুতা, ওপরে কাপড়, সোল রাবার বা প্লাস্টিকের'],
    ['6404.19.00', 'It is a non-sports shoe with a cloth upper and rubber or plastic sole', 'সাধারণ জুতা, ওপরে কাপড়, সোল রাবার বা প্লাস্টিকের'],
    ['6402.99.00', 'Its upper and sole are both rubber or plastic (PU, PVC)', 'ওপর ও সোল দুটোই রাবার বা প্লাস্টিকের (পিইউ, পিভিসি)'],
    ['6403.99.00', 'Its upper is leather and it does not cover the ankle', 'ওপরে চামড়া, গোড়ালি ঢাকে না']]],
  ['sandal|slipper|flip flop|স্যান্ডেল|চপ্পল', [
    ['6402.99.00', 'Its upper and sole are both rubber or plastic', 'ওপর ও সোল দুটোই রাবার বা প্লাস্টিকের'],
    ['6402.20.00', 'Its rubber or plastic straps are plugged into the sole (flip-flop)', 'রাবার বা প্লাস্টিকের ফিতা প্লাগ দিয়ে সোলে লাগানো (ফ্লিপ-ফ্লপ)'],
    ['6403.99.00', 'Its upper is leather', 'ওপরে চামড়া'],
    ['6404.19.00', 'Its upper is cloth', 'ওপরে কাপড়']]],
  ['gloves|glove|surgical gloves|hand gloves|গ্লাভস|সার্জিক্যাল গ্লাভস', [
    ['4015.12.00', 'It is a rubber glove for medical or surgical use', 'মেডিকেল বা সার্জিক্যাল কাজের রাবার গ্লাভস'],
    ['4015.19.00', 'It is another rubber glove, such as for cleaning', 'অন্য রাবার গ্লাভস, যেমন পরিষ্কারের কাজের'],
    ['3926.20.10', 'It is a plastic (vinyl, PE) surgical glove', 'প্লাস্টিকের (ভিনাইল, পিই) সার্জিক্যাল গ্লাভস'],
    ['6116.10.00', 'It is a knitted glove coated with rubber or plastic', 'রাবার বা প্লাস্টিকের প্রলেপ দেওয়া নিট গ্লাভস']]],
  // vehicles
  ['brake pad|disc brake pad|brake shoe|brake lining|ব্রেক প্যাড|ব্রেক শু', [
    ['8708.30.00', 'It is mounted on a metal plate for a car, bus or truck brake', 'গাড়ি, বাস বা ট্রাকের ব্রেকের জন্য ধাতব প্লেটে লাগানো'],
    ['6813.81.00', 'It is friction material only, not mounted, without asbestos', 'শুধু ফ্রিকশন ম্যাটেরিয়াল, প্লেটে লাগানো নয়, অ্যাসবেস্টস ছাড়া'],
    ['8714.10.90', 'It is mounted and made for motorcycles', 'মোটরসাইকেলের জন্য তৈরি, প্লেটে লাগানো']]],
  ['car seat cover|seat cover|গাড়ির সিট কভার|সিট কভার', [
    ['6304.93.00', 'It is woven polyester or other synthetic cloth', 'পলিয়েস্টার বা অন্য সিনথেটিক ওভেন কাপড়ের'],
    ['6304.91.00', 'It is knitted cloth', 'নিট কাপড়ের'],
    ['3926.90.99', 'It is plastic sheet with no cloth, or cloth only as backing', 'প্লাস্টিক শিটের, কাপড় নেই বা শুধু পেছনে আছে'],
    ['4205.00.90', 'It is leather', 'চামড়ার তৈরি'],
    ['9401.99.00', 'It is trim cut to be built into the seat, not a loose cover', 'সিটের অংশ হিসেবে বসানোর ট্রিম, আলাদা কভার নয়', 1]]],
  ['car mat|floor mat|car floor mat|ফ্লোর ম্যাট|গাড়ির ম্যাট', [
    ['4016.91.00', 'It is rubber', 'রাবারের তৈরি'],
    ['3918.10.00', 'It is PVC floor covering', 'পিভিসির ফ্লোর কভারিং'],
    ['5703.39.00', 'It is tufted carpet of polyester or similar fibre', 'পলিয়েস্টার বা এ জাতীয় ফাইবারের টাফটেড কার্পেট']]],
  ['car battery|lead acid battery|ips battery|ups battery|vehicle battery|গাড়ির ব্যাটারি|আইপিএস ব্যাটারি', [
    ['8507.10.00', 'It is a lead-acid battery that starts an engine', 'ইঞ্জিন চালু করার লেড-অ্যাসিড ব্যাটারি'],
    ['8507.20.10', 'It is another sealed lead-acid battery of up to 85 Ah', 'অন্য সিলড লেড-অ্যাসিড ব্যাটারি, ৮৫ অ্যাম্পিয়ার পর্যন্ত'],
    ['8507.20.90', 'It is another lead-acid battery, above 85 Ah or not sealed', 'অন্য লেড-অ্যাসিড ব্যাটারি, ৮৫ অ্যাম্পিয়ারের বেশি বা সিলড নয়'],
    ['8507.60.00', 'It is a lithium-ion battery', 'এটি লিথিয়াম-আয়ন ব্যাটারি']]],
  // machinery
  ['water pump|submersible pump|pump|পানির পাম্প|পাম্প', [
    ['8413.70.00', 'It is a centrifugal pump, as most electric water pumps are', 'এটি সেন্ট্রিফিউগাল পাম্প, বেশির ভাগ বৈদ্যুতিক পানির পাম্প এমন'],
    ['8413.81.00', 'It works another way, such as a screw or diaphragm pump', 'অন্যভাবে কাজ করে, যেমন স্ক্রু বা ডায়াফ্রাম পাম্প'],
    ['8413.30.00', 'It is a fuel, oil or coolant pump of an engine', 'এটি ইঞ্জিনের ফুয়েল, তেল বা কুল্যান্ট পাম্প', 1]]],
  ['air compressor|compressor|কম্প্রেসর', [
    ['8414.80.10', 'It compresses air, for a workshop or factory', 'বাতাস কমপ্রেস করে, ওয়ার্কশপ বা কারখানার জন্য'],
    ['8414.30.90', 'It is for a fridge or freezer, not industrial type', 'ফ্রিজ বা ফ্রিজারের কম্প্রেসর, শিল্প ধরনের নয়'],
    ['8414.80.49', 'It is for an air conditioner, not industrial type', 'এসির কম্প্রেসর, শিল্প ধরনের নয়']]],
  // toys, cosmetics, chemicals, food
  ['toy|toys|doll|toy car|toy gun|খেলনা|খেলনা গাড়ি|পুতুল', [
    ['9503.00.90', 'It is made for children to play with', 'শিশুদের খেলার জন্য তৈরি'],
    ['9503.00.10', 'It is a puzzle', 'এটি পাজল'],
    ['9504.50.00', 'It is a video game console or machine', 'এটি ভিডিও গেম কনসোল বা মেশিন', 1]]],
  ['face cream|skin cream|lotion|sunscreen|petroleum jelly|ক্রিম|লোশন|ফেস ক্রিম', [
    ['3304.99.10', 'It is a face or skin cream', 'এটি মুখ বা ত্বকের ক্রিম'],
    ['3304.99.20', 'It is a moisturising lotion', 'এটি ময়েশ্চারাইজিং লোশন'],
    ['3304.99.30', 'It is petroleum jelly', 'এটি পেট্রোলিয়াম জেলি'],
    ['3304.99.90', 'It is another skin care product, such as sunscreen', 'এটি ত্বকের অন্য পণ্য, যেমন সানস্ক্রিন']]],
  ['detergent|washing powder|cleaner|ডিটারজেন্ট|ওয়াশিং পাউডার', [
    ['3402.50.00', 'It is packed for retail sale', 'খুচরা বিক্রির প্যাকেটে'],
    ['3402.90.10', 'It is detergent in bulk', 'বাল্ক আকারে ডিটারজেন্ট'],
    ['3402.90.20', 'It is a cleaning preparation in bulk, not a detergent', 'বাল্ক আকারে ক্লিনিং প্রিপারেশন, ডিটারজেন্ট নয়']]],
  ['glue|adhesive|super glue|silicone sealant|sealant|আঠা|গ্লু|সিলিকন', [
    ['3506.10.00', 'It is glue in retail packs of up to 1 kg', '১ কেজি পর্যন্ত খুচরা প্যাকেটে আঠা'],
    ['3506.91.90', 'It is polymer or rubber based glue in bigger packs', 'বড় প্যাকে পলিমার বা রাবারভিত্তিক আঠা'],
    ['3214.10.00', 'It is a sealant or putty that fills gaps', 'এটি ফাঁক বন্ধ করার সিল্যান্ট বা পুটি', 1]]],
  ['chocolate|চকলেট', [
    ['1806.32.00', 'It is a bar or block of up to 2 kg, not filled', '২ কেজি পর্যন্ত বার বা ব্লক, ভেতরে পুর নেই'],
    ['1806.31.00', 'It is a bar or block of up to 2 kg with a filling', '২ কেজি পর্যন্ত বার বা ব্লক, ভেতরে পুর আছে'],
    ['1806.90.00', 'It is in another form, such as balls, dragees or spread', 'অন্য আকারে, যেমন বল, ড্রাজি বা স্প্রেড'],
    ['1704.90.10', 'It is white chocolate or candy with no cocoa, in retail packs', 'হোয়াইট চকলেট বা কোকো ছাড়া ক্যান্ডি, খুচরা প্যাকেটে']]],
  ['almond|কাঠবাদাম|আলমন্ড', [
    ['0802.12.90', 'It is shelled and packed above 2.5 kg', 'খোসা ছাড়ানো, ২.৫ কেজির বেশি প্যাকে'],
    ['0802.12.10', 'It is shelled, in packs or cans of up to 2.5 kg', 'খোসা ছাড়ানো, ২.৫ কেজি পর্যন্ত প্যাকেট বা ক্যানে'],
    ['0802.11.90', 'It is in shell and packed above 2.5 kg', 'খোসাসহ, ২.৫ কেজির বেশি প্যাকে', 1]]]
].map(([names, codes]) => ({ names, codes: codes.map(([code, en, bn, other]) => ({ code, cond: [en, bn], ...(other ? { other: true } : {}) })) }));
