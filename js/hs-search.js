/* HS code lookup and keyword search over the HS 2022 list (js/hs6.js).
   Shared by the browser and the server, so both give the same answer.
   Trade names that never appear in the tariff text ("power bank", "মোবাইল")
   are mapped to subheadings in ALIASES. */
globalThis.DD_SEARCH = (function () {
  /* phrase list -> 6-digit codes, best first. Every code is checked by the tests. */
  const ALIASES = [
    // electronics and electrical
    ['led bulb|led lamp|led light bulb|energy saving led|এলইডি বাল্ব|এলইডি বাতি|led batti', '8539.52 9405.42 8539.51'],
    ['led module|এলইডি মডিউল', '8539.51 8541.41'],
    ['led chip|light emitting diode|smd led', '8541.41 8539.51'],
    ['led panel light|led downlight|led ceiling light|led street light|led flood light|led tube light|led fixture', '9405.42 9405.11 8539.52'],
    ['led strip|led strip light', '9405.42 8539.51'],
    ['chandelier|ঝাড়বাতি', '9405.11 9405.19'],
    ['torch|flashlight|torch light|টর্চ|টর্চ লাইট', '8513.10'],
    ['power bank|powerbank|পাওয়ার ব্যাংক', '8507.60'],
    ['lithium battery|lithium ion battery|li ion battery|লিথিয়াম ব্যাটারি', '8507.60 8506.50'],
    ['car battery|lead acid battery|vehicle battery|গাড়ির ব্যাটারি', '8507.10 8507.20'],
    ['ips battery|ups battery|solar battery', '8507.20 8507.60'],
    ['dry cell|aa battery|aaa battery|pencil battery|alkaline battery|পেন্সিল ব্যাটারি', '8506.10 8506.80'],
    ['charger|mobile charger|phone charger|wall charger|usb charger|battery charger|power adapter|adapter|চার্জার|মোবাইল চার্জার', '8504.40'],
    ['ups|voltage stabilizer|inverter|solar inverter|ইনভার্টার', '8504.40'],
    ['data cable|usb cable|charging cable|hdmi cable|network cable|ক্যাবল|ডাটা ক্যাবল', '8544.42 8544.49'],
    ['electric wire|electric cable|বৈদ্যুতিক তার', '8544.49 8544.42 8544.11'],
    ['mobile phone|smartphone|smart phone|mobile set|cell phone|মোবাইল ফোন|মোবাইল|স্মার্টফোন', '8517.13 8517.14'],
    ['feature phone|button phone', '8517.14'],
    ['router|wifi router|modem|network switch|রাউটার', '8517.62'],
    ['mobile phone parts|mobile display|phone display|mobile lcd|মোবাইল ডিসপ্লে', '8517.79 8524.11 8524.91'],
    ['headphone|earphone|earbuds|headset|bluetooth headset|হেডফোন|ইয়ারফোন', '8518.30'],
    ['bluetooth speaker|speaker|sound box|স্পিকার', '8518.21 8518.22 8518.29'],
    ['microphone|মাইক্রোফোন', '8518.10'],
    ['smart watch|smartwatch|স্মার্ট ওয়াচ', '8517.62 9102.12'],
    ['laptop|laptop computer|laptop pc|notebook computer|tablet pc|tablet computer|ipad|ল্যাপটপ|ট্যাব', '8471.30'],
    ['desktop computer|computer|pc|কম্পিউটার', '8471.41 8471.49 8471.50'],
    ['computer keyboard|computer mouse|keyboard mouse|scanner', '8471.60'],
    ['hard disk|hard drive|ssd|solid state drive|হার্ড ডিস্ক', '8471.70 8523.51'],
    ['pen drive|pendrive|usb flash drive|memory card|flash drive|পেনড্রাইভ|মেমোরি কার্ড', '8523.51'],
    ['computer parts|motherboard|graphics card|ram|মাদারবোর্ড', '8473.30'],
    ['computer monitor|monitor|মনিটর', '8528.52 8528.59'],
    ['television|tv|led tv|smart tv|টেলিভিশন|টিভি', '8528.72 8528.73'],
    ['tv parts|open cell|tv panel', '8529.90 8524.91'],
    ['projector|প্রজেক্টর', '8528.62 8528.69'],
    ['printer|প্রিন্টার', '8443.32 8443.31'],
    ['toner|toner cartridge|printer cartridge|ink cartridge', '8443.99 3215.11'],
    ['photocopier|photocopy machine|ফটোকপি মেশিন', '8443.31 8443.32'],
    ['cctv|cctv camera|ip camera|digital camera|camera|ক্যামেরা', '8525.89'],
    ['dvr|nvr|video recorder', '8521.90'],
    ['drone|ড্রোন', '8806.22 8806.21 8806.23'],
    ['switch socket|electric switch|সুইচ', '8536.50 8536.69'],
    ['electric plug|plug|socket|multiplug|সকেট', '8536.69'],
    ['circuit breaker|mcb', '8536.20'],
    ['transformer|ট্রান্সফরমার', '8504.21 8504.31 8504.34'],
    ['electric motor|ac motor|dc motor|মোটর', '8501.10 8501.40 8501.52'],
    ['generator|diesel generator|জেনারেটর', '8502.11 8502.12 8502.20'],
    ['solar panel|solar module|সোলার প্যানেল', '8541.43'],
    ['remote control|রিমোট', '8526.92'],
    ['integrated circuit|ic chip|microcontroller', '8542.31 8542.39'],
    ['electric meter|energy meter|prepaid meter', '9028.30'],
    ['calculator|ক্যালকুলেটর', '8470.10'],
    // home appliances
    ['refrigerator|fridge|ফ্রিজ|রেফ্রিজারেটর', '8418.10 8418.21'],
    ['deep freezer|freezer|ডিপ ফ্রিজ', '8418.30 8418.40'],
    ['air conditioner|ac|split ac|এসি|এয়ার কন্ডিশনার', '8415.10 8415.81 8415.90'],
    ['washing machine|ওয়াশিং মেশিন', '8450.11 8450.12 8450.20'],
    ['ceiling fan|table fan|electric fan|fan|rechargeable fan|ফ্যান|পাখা', '8414.51'],
    ['microwave oven|মাইক্রোওয়েভ', '8516.50'],
    ['rice cooker|electric rice cooker|রাইস কুকার', '8516.60 8516.79'],
    ['electric oven|induction cooker|electric cooker|ইন্ডাকশন', '8516.60'],
    ['electric kettle|কেটলি', '8516.10 8516.79'],
    ['electric iron|iron press|ইস্ত্রি', '8516.40'],
    ['hair dryer|হেয়ার ড্রায়ার', '8516.31'],
    ['room heater|রুম হিটার', '8516.29'],
    ['geyser|water heater|গিজার', '8516.10 8419.11'],
    ['blender|juicer|mixer grinder|ব্লেন্ডার', '8509.40'],
    ['vacuum cleaner|ভ্যাকুয়াম ক্লিনার', '8508.11'],
    ['water purifier|water filter|পানির ফিল্টার', '8421.21'],
    ['trimmer|hair trimmer|hair clipper|ট্রিমার', '8510.20'],
    ['shaver|electric shaver', '8510.10'],
    ['gas stove|gas burner|গ্যাসের চুলা|চুলা', '7321.11'],
    ['sewing machine|সেলাই মেশিন', '8452.10 8452.21 8452.29'],
    // machinery
    ['water pump|submersible pump|pump|পানির পাম্প|পাম্প', '8413.70 8413.81'],
    ['air compressor|compressor|কম্প্রেসর', '8414.80 8414.30 8414.40'],
    ['forklift|ফর্কলিফট', '8427.20 8427.10'],
    ['excavator|এক্সকাভেটর', '8429.52'],
    ['elevator|lift|লিফট', '8428.10'],
    ['escalator|এসকেলেটর', '8428.40'],
    ['ball bearing|bearing|বিয়ারিং', '8482.10 8482.20 8482.80'],
    ['drill machine|electric drill|ড্রিল মেশিন', '8467.21'],
    ['angle grinder|grinder machine', '8467.29'],
    ['welding machine|ওয়েল্ডিং মেশিন', '8515.39 8515.31'],
    ['packaging machine|packing machine|filling machine|প্যাকিং মেশিন', '8422.30 8422.40'],
    ['injection molding machine|injection moulding machine', '8477.10'],
    ['knitting machine|নিটিং মেশিন', '8447.12 8447.20'],
    ['weaving loom|power loom|তাঁত', '8446.21 8446.30'],
    ['tractor|power tiller|ট্রাক্টর|পাওয়ার টিলার', '8701.91 8701.92 8701.10'],
    ['water tap|faucet|bathroom tap|valve|পানির কল|ভালভ', '8481.80'],
    ['engine oil filter|oil filter|fuel filter', '8421.23'],
    ['air filter', '8421.31'],
    // vehicles
    ['motor car|private car|sedan|গাড়ি', '8703.22 8703.23 8703.21'],
    ['hybrid car|হাইব্রিড গাড়ি', '8703.40 8703.60'],
    ['electric car|ev car|ইলেকট্রিক গাড়ি', '8703.80'],
    ['motorcycle|motorbike|মোটরসাইকেল|মোটর সাইকেল', '8711.20 8711.10'],
    ['electric bike|electric scooter|e bike|ই বাইক', '8711.60'],
    ['bicycle|সাইকেল|বাইসাইকেল', '8712.00'],
    ['brake pad|disc brake|brake shoe|brake lining|ব্রেক প্যাড', '8708.30 6813.81'],
    ['car parts|auto parts|vehicle parts|spare parts car|গাড়ির যন্ত্রাংশ', '8708.99 8708.29'],
    ['motorcycle parts|মোটরসাইকেল পার্টস', '8714.10'],
    ['bicycle parts|সাইকেল পার্টস', '8714.99 8714.91'],
    ['car tyre|car tire|tyre|tire|টায়ার', '4011.10 4011.20'],
    ['motorcycle tyre|motorcycle tire', '4011.40'],
    ['truck tyre|bus tyre', '4011.20'],
    ['shock absorber', '8708.80'],
    ['clutch plate|clutch', '8708.93'],
    ['headlight|car headlight|tail light', '8512.20'],
    ['spark plug|স্পার্ক প্লাগ', '8511.10'],
    ['engine oil|lubricant|lubricating oil|mobil|মবিল', '2710.19 3403.19'],
    // garments and textiles
    ['t shirt|tshirt|cotton t shirt|টি শার্ট|গেঞ্জি', '6109.10 6109.90'],
    ['shirt|mens shirt|শার্ট', '6205.20 6205.30 6105.10'],
    ['polo shirt|পোলো শার্ট', '6105.10 6105.20'],
    ['jeans|denim pant|trousers|pant|জিন্স|প্যান্ট', '6203.42 6204.62 6203.43'],
    ['sweater|pullover|hoodie|jumper|সোয়েটার', '6110.20 6110.30 6110.11'],
    ['jacket|winter jacket|জ্যাকেট', '6201.40 6202.40 6203.33'],
    ['bra|brassiere', '6212.10'],
    ['underwear|briefs|আন্ডারওয়্যার', '6107.11 6108.21'],
    ['socks|মোজা', '6115.95 6115.96'],
    ['baby clothes|baby dress|kids baby garments|বাচ্চাদের কাপড়', '6111.20 6209.20 6111.30'],
    ['three piece|3 piece dress|unstitched three piece|salwar kameez|shalwar kameez|থ্রি পিস|সালোয়ার কামিজ', '5208.52 5407.61 6204.22 6204.23'],
    ['saree|sari|শাড়ি', '5208.52 5407.61 5007.20'],
    ['scarf|shawl|hijab|শাল|হিজাব|স্কার্ফ', '6214.30 6214.20 6214.40'],
    ['necktie|tie|টাই', '6215.20 6215.10'],
    ['baseball cap|hat|টুপি', '6505.00'],
    ['towel|তোয়ালে', '6302.60'],
    ['bed sheet|bedsheet|bed cover|বিছানার চাদর|বেডশিট', '6302.21 6302.31 6304.19'],
    ['curtain|পর্দা', '6303.92 6303.12'],
    ['blanket|কম্বল', '6301.40 6301.30 6301.20'],
    ['carpet|rug|কার্পেট', '5703.39 5702.42 5705.00'],
    ['mosquito net|মশারি', '6304.20'],
    ['printed cotton fabric|cotton printed fabric|প্রিন্টেড কটন কাপড়', '5208.52 5208.51 5209.52'],
    ['cotton fabric|cotton woven fabric|কটন কাপড়|সুতি কাপড়', '5208.12 5208.32 5208.52 5209.12'],
    ['denim fabric|ডেনিম', '5209.42 5211.42'],
    ['knit fabric|cotton knit fabric|knitted fabric|নিট কাপড়', '6006.22 6006.32 6004.10'],
    ['polyester fabric|পলিয়েস্টার কাপড়', '5407.61 5407.52 5512.19'],
    ['cotton yarn|সুতা|কটন সুতা', '5205.12 5205.22 5205.23'],
    ['polyester yarn', '5402.33 5402.47 5509.21'],
    ['raw cotton|তুলা', '5201.00'],
    ['sewing thread|সেলাই সুতা', '5508.10 5401.10 5204.11'],
    ['zipper|zip fastener|chain zipper|চেইন|জিপার', '9607.11 9607.19 9607.20'],
    ['button|plastic button|বোতাম', '9606.21 9606.22 9606.29'],
    ['non woven fabric|nonwoven', '5603.12 5603.92'],
    ['lace fabric|lace|লেইস', '5804.21 5804.29'],
    // footwear and bags
    ['leather shoes|leather shoe|চামড়ার জুতা', '6403.99 6403.59 6403.91'],
    ['shoes|shoe|sneakers|জুতা', '6404.19 6403.99 6402.99'],
    ['sports shoes|running shoes|football boot|কেডস', '6404.11 6402.19 6403.19'],
    ['sandal|slipper|flip flop|স্যান্ডেল', '6402.20 6402.99 6403.99'],
    ['shoe sole|shoe parts', '6406.20 6406.90'],
    ['school bag|backpack|travel bag|ব্যাগ|স্কুল ব্যাগ', '4202.92'],
    ['laptop bag|briefcase|suitcase|trolley bag|luggage|লাগেজ|ট্রলি ব্যাগ', '4202.12 4202.11 4202.19'],
    ['handbag|ladies bag|purse|হ্যান্ডব্যাগ|ভ্যানিটি ব্যাগ', '4202.22 4202.21'],
    ['wallet|money bag|মানিব্যাগ', '4202.31 4202.32'],
    ['phone case|mobile cover|phone cover|mobile case|মোবাইল কভার', '3926.90 4202.32'],
    ['screen protector|tempered glass|গ্লাস প্রটেক্টর', '7007.19 3919.90'],
    // cosmetics and household
    ['face cream|skin cream|cosmetics|lotion|sunscreen|face wash|makeup|ক্রিম|কসমেটিক্স|লোশন', '3304.99'],
    ['lipstick|লিপস্টিক', '3304.10'],
    ['nail polish|নেইল পলিশ', '3304.30'],
    ['shampoo|শ্যাম্পু', '3305.10'],
    ['hair oil|hair color|hair colour|চুলের তেল', '3305.90'],
    ['perfume|body spray|attar|পারফিউম|আতর', '3303.00 3307.20'],
    ['deodorant', '3307.20'],
    ['toothpaste|টুথপেস্ট', '3306.10'],
    ['toothbrush|টুথব্রাশ', '9603.21'],
    ['soap|toilet soap|সাবান', '3401.11 3401.19 3401.30'],
    ['detergent|washing powder|ডিটারজেন্ট', '3402.50'],
    ['diaper|baby diaper|sanitary napkin|sanitary pad|ডায়াপার|ন্যাপকিন', '9619.00'],
    ['tissue paper|toilet paper|facial tissue|টিস্যু', '4818.10 4818.20'],
    ['razor|razor blade|রেজার|ব্লেড', '8212.10 8212.20'],
    ['mosquito repellent|insecticide|coil|মশার কয়েল', '3808.91'],
    ['sanitizer|disinfectant|স্যানিটাইজার', '3808.94'],
    ['umbrella|ছাতা', '6601.91 6601.99'],
    ['mattress|ম্যাট্রেস', '9404.21 9404.29'],
    ['office chair|revolving chair|chair|চেয়ার', '9401.39 9401.31 9401.71'],
    ['sofa|সোফা', '9401.61 9401.71'],
    ['wooden furniture|bed|wardrobe|ফার্নিচার|খাট|আলমারি', '9403.50 9403.60'],
    ['office table|metal furniture', '9403.10 9403.20 9403.30'],
    ['cookware|non stick pan|frying pan|pressure cooker|ফ্রাই প্যান|প্রেশার কুকার', '7615.10 7323.93'],
    ['stainless steel utensils|kitchen utensils|স্টিলের বাসন', '7323.93 8215.99'],
    ['water bottle|plastic tableware|plastic kitchenware|প্লাস্টিকের বাসন', '3924.10 3923.30'],
    ['plastic spoon|plastic plate|plastic cup|plastic bowl', '3924.10'],
    ['spoon|fork|চামচ', '8215.99 8215.20'],
    ['aluminium ladder', '7616.99'],
    ['steel ladder', '7326.90'],
    ['bamboo basket|cane basket', '4602.11 4602.12'],
    ['table lamp|desk lamp|টেবিল ল্যাম্প', '9405.21 9405.29'],
    ['wooden door|কাঠের দরজা', '4418.29 4418.21'],
    ['vacuum flask|thermos|ফ্লাস্ক', '9617.00'],
    ['crockery|dinner set|ceramic tableware|mug|প্লেট|সিরামিক প্লেট', '6911.10 6912.00'],
    ['glassware|drinking glass|কাচের গ্লাস', '7013.37 7013.49'],
    // toys, sports, stationery, optics
    ['toy|toys|doll|toy car|toy gun|খেলনা|খেলনা গাড়ি|পুতুল', '9503.00'],
    ['baby stroller|baby carriage|stroller', '8715.00'],
    ['guitar|গিটার', '9202.90'],
    ['video game|playstation|gaming console', '9504.50'],
    ['playing cards|তাস', '9504.40'],
    ['football|cricket ball|ফুটবল', '9506.62 9506.69'],
    ['cricket bat|ক্রিকেট ব্যাট', '9506.99'],
    ['treadmill|gym equipment|fitness equipment|dumbbell', '9506.91'],
    ['ball pen|ballpoint pen|কলম', '9608.10'],
    ['pencil|পেন্সিল', '9609.10'],
    ['exercise book|note book paper|খাতা', '4820.20 4820.10'],
    ['book|printed book|বই', '4901.99'],
    ['a4 paper|copy paper|offset paper|printing paper|কাগজ', '4802.56 4802.55'],
    ['newsprint', '4801.00'],
    ['wrist watch|watch|হাতঘড়ি|ঘড়ি', '9102.11 9102.21 9101.11'],
    ['wall clock|দেয়াল ঘড়ি', '9105.21'],
    ['sunglass|sunglasses|সানগ্লাস', '9004.10'],
    ['spectacle frame|glasses frame|চশমার ফ্রেম', '9003.11 9003.19'],
    ['imitation jewellery|artificial jewelry|fashion jewellery|ইমিটেশন গহনা', '7117.19 7117.90'],
    ['gold jewellery|স্বর্ণালংকার', '7113.19'],
    ['gas lighter|cigarette lighter|লাইটার', '9613.10 9613.20'],
    // medical
    ['medicine|tablet medicine|ওষুধ|ঔষধ', '3004.90'],
    ['antibiotic', '3004.20 3004.10'],
    ['vaccine|টিকা', '3002.41'],
    ['syringe|সিরিঞ্জ', '9018.31'],
    ['surgical mask|face mask|মাস্ক', '6307.90'],
    ['surgical gloves|সার্জিক্যাল গ্লাভস', '4015.12'],
    ['blood pressure machine|bp machine|প্রেশার মাপার মেশিন', '9018.90'],
    ['thermometer|থার্মোমিটার', '9025.11 9025.19'],
    ['test kit|diagnostic kit|reagent', '3822.19 3822.13'],
    ['wheelchair|হুইল চেয়ার', '8713.10 8713.90'],
    ['hearing aid', '9021.40'],
    // food
    ['milk powder|powder milk|গুঁড়া দুধ|গুড়া দুধ', '0402.21 0402.10 0402.29'],
    ['infant formula|baby milk|baby food|শিশু খাদ্য', '1901.10'],
    ['basmati rice|rice|চাল', '1006.30'],
    ['wheat|গম', '1001.99 1001.19'],
    ['maize|corn|ভুট্টা', '1005.90'],
    ['lentil|masur dal|মসুর ডাল', '0713.40'],
    ['chickpea|chola|ছোলা', '0713.20'],
    ['onion|পেঁয়াজ', '0703.10'],
    ['garlic|রসুন', '0703.20'],
    ['ginger|আদা', '0910.11'],
    ['potato|আলু', '0701.90'],
    ['turmeric|হলুদ', '0910.30'],
    ['dry chilli|chilli powder|শুকনা মরিচ', '0904.21 0904.22'],
    ['cardamom|এলাচ', '0908.31'],
    ['cinnamon|দারুচিনি', '0906.11'],
    ['clove|লবঙ্গ', '0907.10'],
    ['cumin|জিরা', '0909.31'],
    ['black pepper|গোলমরিচ', '0904.11'],
    ['apple|আপেল', '0808.10'],
    ['orange|malta|কমলা|মাল্টা', '0805.10 0805.21'],
    ['grapes|আঙুর', '0806.10'],
    ['raisin|কিসমিস', '0806.20'],
    ['dates|khejur|খেজুর', '0804.10'],
    ['almond|কাঠবাদাম', '0802.12 0802.11'],
    ['cashew nut|কাজুবাদাম', '0801.32 0801.31'],
    ['sugar|চিনি', '1701.99 1701.14'],
    ['soybean oil|soyabean oil|সয়াবিন তেল', '1507.90 1507.10'],
    ['palm oil|পাম তেল', '1511.90 1511.10'],
    ['mustard oil|সরিষার তেল', '1514.99'],
    ['olive oil|অলিভ অয়েল', '1509.20 1509.90'],
    ['chocolate|চকলেট', '1806.32 1806.31 1806.90'],
    ['candy|sugar candy|চকোলেট ক্যান্ডি|লজেন্স', '1704.90'],
    ['biscuit|cookies|বিস্কুট', '1905.31'],
    ['noodles|pasta|নুডলস', '1902.30 1902.19'],
    ['instant coffee|ইনস্ট্যান্ট কফি', '2101.11'],
    ['coffee|coffee bean|কফি', '0901.21 0901.11'],
    ['tea|black tea|চা|চা পাতা', '0902.40 0902.30'],
    ['fruit juice|juice|জুস', '2009.89 2009.12'],
    ['energy drink|soft drink|কোমল পানীয়', '2202.10 2202.99'],
    ['frozen fish|মাছ', '0303.89'],
    ['cigarette|সিগারেট', '2402.20'],
    // materials
    ['clinker|ক্লিংকার', '2523.10'],
    ['cement|portland cement|সিমেন্ট', '2523.29 2523.21'],
    ['coal|কয়লা', '2701.12 2701.19'],
    ['stone chips|crushed stone|পাথর', '2517.10'],
    ['ms rod|steel rod|deformed bar|রড', '7214.20 7213.10'],
    ['steel scrap|iron scrap|scrap metal|স্ক্র্যাপ', '7204.49 7204.41'],
    ['steel coil|hr coil|hot rolled coil', '7208.37 7208.38 7208.39'],
    ['cold rolled coil|cr coil', '7209.16 7209.17'],
    ['gi sheet|galvanized sheet|galvanised sheet|ঢেউটিন', '7210.41 7210.49'],
    ['stainless steel sheet', '7219.33 7219.34'],
    ['steel pipe|ms pipe|স্টিল পাইপ', '7306.30 7306.61'],
    ['steel nut bolt|screw|bolt|nut bolt|স্ক্রু|নাট বল্টু', '7318.15 7318.16 7318.14'],
    ['nail|iron nail|পেরেক', '7317.00'],
    ['door lock|padlock|তালা', '8301.40 8301.10'],
    ['hinge|door hinge|কব্জা', '8302.10'],
    ['hand tools|spanner|wrench|রেঞ্চ', '8204.11 8204.12 8206.00'],
    ['aluminium foil|aluminum foil|ফয়েল', '7607.11 7607.19'],
    ['aluminium profile|aluminum profile', '7604.21 7604.29'],
    ['copper wire|তামার তার', '7408.11 7408.19'],
    ['ceramic tiles|floor tiles|wall tiles|টাইলস', '6907.21 6907.22 6907.23'],
    ['marble|মার্বেল', '6802.21 6802.91'],
    ['granite|গ্রানাইট', '6802.23 6802.93'],
    ['commode|wash basin|sanitary ware|toilet pan|বেসিন|কমোড', '6910.10 6910.90'],
    ['plywood|প্লাইউড', '4412.33 4412.39'],
    ['mdf board|mdf', '4411.14 4411.13'],
    ['timber|wood log|কাঠ', '4407.99 4403.99'],
    ['pp granules|polypropylene|pp resin', '3902.10'],
    ['pe granules|polyethylene|hdpe|ldpe', '3901.20 3901.10'],
    ['pvc resin|পিভিসি রেজিন', '3904.10'],
    ['pet chips|pet resin', '3907.61 3907.69'],
    ['pvc pipe|plastic pipe|পিভিসি পাইপ', '3917.23'],
    ['plastic bag|poly bag|পলিব্যাগ', '3923.21 3923.29'],
    ['bopp film|plastic film', '3920.20 3920.10'],
    ['adhesive tape|scotch tape|টেপ', '3919.10 3919.90'],
    ['glue|adhesive|আঠা', '3506.10 3506.91'],
    ['paint|রং|পেইন্ট', '3209.10 3208.90'],
    ['printing ink|কালি', '3215.19 3215.11'],
    ['reactive dye|reactive dyes', '3204.16'],
    ['disperse dye|disperse dyes', '3204.11'],
    ['urea|urea fertilizer|ইউরিয়া', '3102.10'],
    ['dap fertilizer|dap', '3105.30'],
    ['tsp fertilizer|tsp', '3103.11'],
    ['potash|mop fertilizer', '3104.20'],
    ['caustic soda|কস্টিক সোডা', '2815.11 2815.12'],
    ['soda ash', '2836.20'],
    ['hydrogen peroxide', '2847.00'],
    ['corrugated box|carton box|কার্টন', '4819.10'],
    ['sticker|printed label|লেবেল', '4821.10'],
    ['petrol|gasoline|octane|পেট্রোল', '2710.12'],
    ['diesel|ডিজেল', '2710.19'],
    ['lpg|এলপিজি', '2711.12 2711.13 2711.19'],
    ['bitumen|বিটুমিন', '2713.20'],
    ['glass sheet|float glass|কাচ', '7005.29 7005.21'],
    ['mirror|আয়না', '7009.92 7009.91']
  ];

  const STOP = new Set(('a an the of and or for with without to in on by from as at is are be used use using not nor other than whether including excluding ' +
    'n e c no item heading headings chapter kind type types parts thereof made new set pack packing retail box pcs piece pieces brand model size inch watt volt cm mm kg gsm width ' +
    'cool white black red blue green colour color high quality china er ar jonno o ebong').split(' '));

  function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
    return w;
  }
  const rawTokens = s => String(s || '').normalize('NFC').toLowerCase()
    .replace(/য়/g, 'য\u09bc').replace(/ড়/g, 'ড\u09bc').replace(/ঢ়/g, 'ঢ\u09bc')
    .replace(/aluminum/g, 'aluminium').replace(/fertilizer/g, 'fertiliser').replace(/\btires?\b/g, 'tyre').replace(/jewelry/g, 'jewellery')
    .replace(/\bt[\s-]shirts?\b/g, 'tshirt').replace(/\bwi[\s-]fi\b/g, 'wifi').replace(/টি[\s-]শার্ট/g, 'টিশার্ট')
    .split(/[^a-z0-9\u0980-\u09ff]+/).filter(Boolean);
  // words that say something: no sizes ("9w", "e27", "230v"), no filler
  const tokens = s => rawTokens(s).filter(w => !/\d/.test(w) || /^(a4)$/.test(w)).map(stem).filter(w => w.length > 1 && !STOP.has(w));
  const aliasTokens = s => rawTokens(s).map(stem);

  // "other than cotton", "(excluding ...)" name what the line does NOT cover
  const positive = d => d.replace(/\([^)]*(excluding|other than|not including)[^)]*\)/gi, ' ').replace(/\b(other than|excluding|not including|but not)\b[^,;]*/gi, ' ').replace(/n\.e\.c\.[^,;]*/gi, ' ');

  const dot = d => (d.length === 4 ? d.slice(0, 2) + '.' + d.slice(2) : d.length === 6 ? d.slice(0, 4) + '.' + d.slice(4) : d.slice(0, 4) + '.' + d.slice(4, 6) + '.' + d.slice(6, 8));

  let H = null;
  function load() {
    if (H) return H;
    if (!globalThis.DD_HS6) return null;
    const heads = new Map(), subs = new Map();
    for (const ln of globalThis.DD_HS6.split('\n')) {
      const i = ln.indexOf('\t'); if (i < 0) continue;
      const c = ln.slice(0, i), d = ln.slice(i + 1);
      if (i === 4) heads.set(c, d); else subs.set(dot(c), d);
    }
    const alias = [];
    for (const [ph, codes] of ALIASES) for (const p of ph.split('|')) alias.push({ w: Array.from(new Set(aliasTokens(p))), codes: codes.split(' ') });
    H = { heads, subs, alias };
    return H;
  }

  /* extra: Map of 6-digit code -> more text (the national 8-digit lines) */
  function buildIndex(extra) {
    const h = load(); if (!h) return null;
    const docs = [], df = new Map();
    const add = (code, own) => {
      const head = new Set(tokens(positive(h.heads.get(code.slice(0, 4)) || '')));
      const ownSet = new Set(tokens(positive(own)));
      docs.push({ code, own: ownSet, head });
      for (const w of new Set([...ownSet, ...head])) df.set(w, (df.get(w) || 0) + 1);
    };
    for (const [code, d] of h.subs) add(code, d + ' ' + ((extra && extra.get(code)) || ''));
    if (extra) for (const [code, d] of extra) if (!h.subs.has(code)) add(code, d);
    return { docs, df, n: docs.length };
  }
  let baseIndex = null;

  /* Entries of `list` ({ w: tokens }) whose words are all in the text, best first:
     the most specific phrases win. rank >= 1000 means it names the goods themselves. */
  function phraseHits(query, list) {
    const words = aliasTokens(query), all = new Set(words);
    let hits = list.filter(a => a.w.every(w => all.has(w)));
    hits = hits.filter(a => !hits.some(b => b !== a && b.w.length > a.w.length && a.w.every(w => b.w.includes(w))));
    // a two-letter trade name ("ac") is only trusted when nothing else matched
    const sure = hits.filter(a => a.w.length > 1 || a.w[0].length > 2);
    if (sure.length) hits = sure;
    // "charger for mobile phones" is a charger, and so is "laptop charger": what comes
    // after "for" counts less, and before it the last name wins
    const cut = words.indexOf('for') > 0 ? words.indexOf('for') : words.length;
    const rank = a => { const at = Math.max(...a.w.map(w => words.indexOf(w))); return (at > cut ? 0 : 1000) + a.w.length * 100 + at; };
    hits.sort((a, b) => rank(b) - rank(a));
    return { hits, rank, words };
  }

  /* Returns [{code: 'XXXX.XX', fit: 'strong'|'good'|'weak', score}] best first. */
  function search(query, opts = {}) {
    const h = load(); if (!h) return [];
    const idx = opts.index || (baseIndex = baseIndex || buildIndex());
    const max = opts.max || 8;
    const out = new Map();

    // 1. trade names
    const { hits, rank } = phraseHits(query, h.alias);
    hits.forEach((a, ai) => a.codes.forEach((c, i) => { const s = 200 - ai * 20 - i * 6; if (!out.has(c) || out.get(c).score < s) out.set(c, { code: c, fit: ai === 0 && rank(a) >= 1000 ? (i === 0 ? 'strong' : 'good') : 'weak', score: s }); }));

    // 2. words of the official descriptions
    const q = Array.from(new Set(tokens(query)));
    if (q.length) {
      const idf = q.map(w => Math.log(1 + idx.n / (1 + (idx.df.get(w) || 0))));
      const known = q.map(w => idx.df.has(w));
      const total = idf.reduce((a, b) => a + b, 0) || 1;
      const scored = [];
      for (const d of idx.docs) {
        let s = 0, own = 0;
        for (let i = 0; i < q.length; i++) {
          if (!known[i]) continue;
          if (d.own.has(q[i])) { s += idf[i]; own++; } else if (d.head.has(q[i])) s += idf[i] * 0.55;
        }
        if (s > 0) { const cov = s / total; scored.push({ code: d.code, cov, s: s * (0.5 + cov) * (1 + 0.6 * own / Math.sqrt(4 + d.own.size)) }); }
      }
      scored.sort((a, b) => b.s - a.s || (a.code < b.code ? -1 : 1));
      const best = scored.length ? scored[0].s : 0;
      const need = out.size ? 0.75 : 0.3;
      for (const x of scored.slice(0, 40)) {
        if (x.cov < need || x.s < best * 0.45) continue;
        if (!out.has(x.code)) out.set(x.code, { code: x.code, fit: x.cov >= 0.8 ? 'good' : 'weak', score: 60 * x.s / best });
      }
    }
    return Array.from(out.values()).sort((a, b) => b.score - a.score).slice(0, max);
  }

  return {
    load, search, buildIndex, tokens, dot, phraseHits, phrase: p => Array.from(new Set(aliasTokens(p))),
    /* description of a 6-digit code ('8539.52'), or '' when the code does not exist */
    sub: code => { const h = load(); return (h && h.subs.get(String(code).slice(0, 7))) || ''; },
    head: code => { const h = load(); return (h && h.heads.get(String(code).replace(/\D/g, '').slice(0, 4))) || ''; },
    subs: () => { const h = load(); return h ? h.subs : new Map(); },
    aliases: () => { const h = load(); return h ? h.alias : []; },
    /* any typed code -> 'XXXX.XX' or 'XXXX.XX.XX', or '' */
    norm: v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length === 6 || d.length === 8 ? dot(d) : ''; }
  };
})();
