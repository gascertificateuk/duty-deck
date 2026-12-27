/* DutyDeck prototype: all mock data lives here so a backend can replace it later.
   Rates are SAMPLE values for the prototype, not the official NBR 2026-27 tariff. */
window.DD_DATA = (function () {
  const SRC = {
    statements: 'https://nbr.gov.bd/publications/customs/eng',
    minValue: 'https://nbr.gov.bd/uploads/sros/189._SRO-226-2025-MV-Del-New_.pdf',
    nbr: 'https://nbr.gov.bd/',
    tariff: 'https://nbr.gov.bd/taxtype/tariff-schedule/eng',
    customs: 'https://customs.gov.bd/',
    wco: 'https://www.wcoomd.org/en/topics/nomenclature.aspx'
  };

  // Sections and chapters used by the database browser
  const sections = [
    { id: 'I', name: ['Live animals; animal products', 'জীবন্ত প্রাণী; প্রাণিজ পণ্য'], chapters: ['04'] },
    { id: 'VI', name: ['Products of the chemical industries', 'রাসায়নিক শিল্পজাত পণ্য'], chapters: ['33'] },
    { id: 'VII', name: ['Plastics and rubber', 'প্লাস্টিক ও রাবার'], chapters: ['39'] },
    { id: 'XI', name: ['Textiles and textile articles', 'বস্ত্র ও বস্ত্রজাত পণ্য'], chapters: ['52', '61'] },
    { id: 'XII', name: ['Footwear and headgear', 'জুতা ও মাথার আবরণ'], chapters: ['64'] },
    { id: 'XIII', name: ['Articles of stone, ceramic, glass', 'পাথর, সিরামিক ও কাচের তৈরি পণ্য'], chapters: ['68'] },
    { id: 'XVI', name: ['Machinery and electrical equipment', 'যন্ত্রপাতি ও বৈদ্যুতিক সরঞ্জাম'], chapters: ['84', '85'] },
    { id: 'XVII', name: ['Vehicles and transport equipment', 'যানবাহন ও পরিবহন সরঞ্জাম'], chapters: ['87'] },
    { id: 'XX', name: ['Miscellaneous manufactured articles', 'বিবিধ শিল্পজাত পণ্য'], chapters: ['94'] }
  ];

  const chapters = {
    '04': ['Dairy produce; eggs; honey', 'দুগ্ধজাত পণ্য; ডিম; মধু'],
    '33': ['Essential oils, perfumery, cosmetics', 'সুগন্ধি তেল, প্রসাধনী'],
    '39': ['Plastics and articles thereof', 'প্লাস্টিক ও প্লাস্টিকের তৈরি পণ্য'],
    '52': ['Cotton', 'তুলা'],
    '61': ['Apparel, knitted or crocheted', 'নিট বা ক্রোশে তৈরি পোশাক'],
    '64': ['Footwear', 'জুতা'],
    '68': ['Articles of stone, plaster, mica and similar', 'পাথর, প্লাস্টার, অভ্র ইত্যাদির তৈরি পণ্য'],
    '84': ['Machinery and mechanical appliances', 'যন্ত্রপাতি ও যান্ত্রিক সরঞ্জাম'],
    '85': ['Electrical machinery and equipment', 'বৈদ্যুতিক যন্ত্রপাতি ও সরঞ্জাম'],
    '87': ['Vehicles other than railway', 'রেলওয়ে ছাড়া অন্যান্য যানবাহন'],
    '94': ['Furniture; lamps and lighting fittings', 'আসবাবপত্র; বাতি ও আলোর ফিটিংস']
  };

  // r = [CD, SD, RD, VAT, AIT, AT] in %
  const lines = [
    { code: '0402.21.00', h: '04.02', d: ['Milk powder, not sweetened, fat > 1.5%', 'দুধের গুঁড়া, চিনি ছাড়া, ফ্যাট ১.৫% এর বেশি'], u: 'kg', r: [10, 0, 0, 15, 5, 5] },
    { code: '3304.99.00', h: '33.04', d: ['Beauty and skin-care preparations, other', 'সৌন্দর্য ও ত্বক পরিচর্যার প্রসাধনী, অন্যান্য'], u: 'kg', r: [25, 45, 3, 15, 5, 5] },
    { code: '3926.90.99', h: '39.26', d: ['Other articles of plastics', 'প্লাস্টিকের অন্যান্য পণ্য'], u: 'kg', r: [25, 0, 3, 15, 5, 5] },
    { code: '5208.12.00', h: '52.08', d: ['Woven cotton fabric, unbleached, plain weave, > 100 g/m²', 'কটন ওভেন কাপড়, ব্লিচ না করা, প্লেইন উইভ, ১০০ গ্রাম/বর্গমিটারের বেশি'], u: 'm', r: [10, 0, 0, 15, 5, 5] },
    { code: '5208.32.00', h: '52.08', d: ['Woven cotton fabric, dyed, plain weave, > 100 g/m²', 'কটন ওভেন কাপড়, রং করা, প্লেইন উইভ, ১০০ গ্রাম/বর্গমিটারের বেশি'], u: 'm', r: [25, 0, 3, 15, 5, 5] },
    { code: '5208.52.00', h: '52.08', d: ['Woven cotton fabric, printed, plain weave, > 100 g/m²', 'কটন ওভেন কাপড়, প্রিন্টেড, প্লেইন উইভ, ১০০ গ্রাম/বর্গমিটারের বেশি'], u: 'm', r: [25, 0, 3, 15, 5, 5], ch: { old: [25, 10, 3, 15, 5, 5] } },
    { code: '5209.52.00', h: '52.09', d: ['Woven cotton fabric, printed, plain weave, > 200 g/m²', 'কটন ওভেন কাপড়, প্রিন্টেড, প্লেইন উইভ, ২০০ গ্রাম/বর্গমিটারের বেশি'], u: 'm', r: [25, 0, 3, 15, 5, 5] },
    { code: '6109.10.00', h: '61.09', d: ['T-shirts and vests of cotton, knitted', 'কটনের নিট টি-শার্ট ও গেঞ্জি'], u: 'pcs', r: [25, 45, 3, 15, 5, 5] },
    { code: '6403.99.00', h: '64.03', d: ['Footwear with leather uppers, other', 'চামড়ার উপরিভাগযুক্ত জুতা, অন্যান্য'], u: 'pair', r: [25, 30, 3, 15, 5, 5] },
    { code: '6813.81.00', h: '68.13', d: ['Brake linings and pads, not containing asbestos', 'ব্রেক লাইনিং ও প্যাড, অ্যাসবেস্টসমুক্ত'], u: 'kg', r: [10, 0, 0, 15, 5, 5] },
    { code: '6813.89.00', h: '68.13', d: ['Other friction material, not containing asbestos', 'অন্যান্য ঘর্ষণ উপকরণ, অ্যাসবেস্টসমুক্ত'], u: 'kg', r: [10, 0, 0, 15, 5, 5] },
    { code: '8415.10.00', h: '84.15', d: ['Air conditioners, wall or window type', 'এয়ার কন্ডিশনার, ওয়াল বা উইন্ডো টাইপ'], u: 'pcs', r: [25, 20, 3, 15, 5, 5], ch: { old: [25, 30, 3, 15, 5, 5] } },
    { code: '8471.30.00', h: '84.71', d: ['Portable computers (laptops) ≤ 10 kg', 'বহনযোগ্য কম্পিউটার (ল্যাপটপ), ১০ কেজি পর্যন্ত'], u: 'pcs', r: [10, 0, 0, 15, 5, 5] },
    { code: '8504.40.90', h: '85.04', d: ['Static converters, other (incl. phone chargers)', 'স্ট্যাটিক কনভার্টার, অন্যান্য (ফোন চার্জারসহ)'], u: 'pcs', r: [10, 0, 0, 15, 5, 5] },
    { code: '8507.60.00', h: '85.07', d: ['Lithium-ion accumulators (incl. power banks)', 'লিথিয়াম-আয়ন ব্যাটারি (পাওয়ার ব্যাংকসহ)'], u: 'pcs', r: [25, 0, 3, 15, 5, 5] },
    { code: '8517.13.00', h: '85.17', d: ['Smartphones', 'স্মার্টফোন'], u: 'pcs', r: [25, 0, 3, 15, 5, 5] },
    { code: '8518.30.00', h: '85.18', d: ['Headphones and earphones', 'হেডফোন ও ইয়ারফোন'], u: 'pcs', r: [25, 20, 3, 15, 5, 5] },
    { code: '8539.51.00', h: '85.39', d: ['LED modules', 'এলইডি মডিউল'], u: 'pcs', r: [10, 0, 0, 15, 5, 5] },
    { code: '8539.52.00', h: '85.39', d: ['LED lamps (bulbs)', 'এলইডি ল্যাম্প (বাল্ব)'], u: 'pcs', r: [25, 0, 3, 15, 5, 5], ch: { old: [25, 10, 3, 15, 5, 5] } },
    { code: '8541.41.00', h: '85.41', d: ['Light-emitting diodes (LED chips)', 'লাইট-এমিটিং ডায়োড (এলইডি চিপ)'], u: 'pcs', r: [1, 0, 0, 15, 5, 5] },
    { code: '8544.42.00', h: '85.44', d: ['Electric conductors with connectors, ≤ 1,000 V', 'কানেক্টরযুক্ত বৈদ্যুতিক তার, ১,০০০ ভোল্ট পর্যন্ত'], u: 'pcs', r: [25, 0, 3, 15, 5, 5] },
    { code: '8708.30.00', h: '87.08', d: ['Brakes and servo-brakes and parts, motor vehicles', 'মোটরযানের ব্রেক, সার্ভো-ব্রেক ও যন্ত্রাংশ'], u: 'kg', r: [25, 0, 3, 15, 5, 5] },
    { code: '8708.99.00', h: '87.08', d: ['Other parts and accessories of motor vehicles', 'মোটরযানের অন্যান্য যন্ত্রাংশ ও এক্সেসরিজ'], u: 'kg', r: [10, 0, 0, 15, 5, 5] },
    { code: '9405.42.00', h: '94.05', d: ['Luminaires and lighting fittings, for LED only', 'শুধু এলইডির জন্য লুমিনেয়ার ও আলোর ফিটিংস'], u: 'pcs', r: [25, 20, 3, 15, 5, 5], ch: { old: [25, 30, 3, 15, 5, 5] } }
  ];

  // Detailed knowledge per code used by the Finder, Compare and Sources drawer
  const info = {
    '8539.52.00': {
      why: ['A complete lamp with an LED light source and a standard cap (E27/B22) that fits an ordinary holder. Heading 85.39 covers lamps; subheading 8539.52 is specific to LED lamps.',
        'স্ট্যান্ডার্ড ক্যাপ (E27/B22) সহ সম্পূর্ণ এলইডি বাতি, যা সাধারণ হোল্ডারে লাগানো যায়। হেডিং ৮৫.৩৯ বাতির জন্য, আর সাবহেডিং ৮৫৩৯.৫২ বিশেষভাবে এলইডি ল্যাম্পের জন্য।'],
      steps: [['Describe it as "LED lamp (bulb), 9W, E27 cap, 230V" on the invoice and packing list.', 'ইনভয়েস ও প্যাকিং লিস্টে লিখুন "LED lamp (bulb), 9W, E27 cap, 230V"।'],
        ['Each unit should be a finished lamp with its own driver inside the bulb body.', 'প্রতিটি ইউনিট হতে হবে সম্পূর্ণ বাতি, যার ড্রাইভার বাল্বের ভেতরেই আছে।'],
        ['Retail boxes should show wattage, lumen and cap type.', 'রিটেইল বক্সে ওয়াট, লুমেন ও ক্যাপের ধরন লেখা থাকা উচিত।']],
      docs: [['BSTI certificate (lamps are on the mandatory list)', 'বিএসটিআই সনদ (বাতি বাধ্যতামূলক তালিকায় আছে)'], ['Certificate of origin', 'সার্টিফিকেট অব অরিজিন'], ['Manufacturer datasheet', 'প্রস্তুতকারকের ডেটাশিট']],
      mistake: ['Declaring complete bulbs as "LED modules" to reach a lower rate. Customs checks the cap and driver at examination.', 'কম রেটের জন্য সম্পূর্ণ বাল্বকে "এলইডি মডিউল" ঘোষণা করা। পরীক্ষার সময় কাস্টমস ক্যাপ ও ড্রাইভার দেখে।'],
      note: ['Chapter 85, Note 12 and subheading notes to 85.39', 'অধ্যায় ৮৫, নোট ১২ এবং ৮৫.৩৯ এর সাবহেডিং নোট'],
      wco: ['Heading 85.39 covers lamps intended to be fitted into a holder. LED lamps of 8539.52 incorporate one or more LEDs and the components needed to operate them.', 'হেডিং ৮৫.৩৯ হোল্ডারে লাগানোর উপযোগী বাতি কভার করে। ৮৫৩৯.৫২ এর এলইডি ল্যাম্পে এক বা একাধিক এলইডি ও চালানোর প্রয়োজনীয় যন্ত্রাংশ থাকে।'],
      check: ['Confirm the cap type and that the driver is built in.', 'ক্যাপের ধরন এবং ড্রাইভার ভেতরে আছে কিনা নিশ্চিত করুন।']
    },
    '9405.42.00': {
      why: ['Fits if the product is a fixture (panel light, downlight, tube fitting) with the LED permanently built in, not a lamp for a holder.', 'যদি পণ্যটি ফিক্সচার হয় (প্যানেল লাইট, ডাউনলাইট, টিউব ফিটিং) যেখানে এলইডি স্থায়ীভাবে বসানো, হোল্ডারের বাতি নয়, তাহলে এটি প্রযোজ্য।'],
      steps: [['Describe it as a fitting: "LED panel light 600×600, 40W, with driver".', 'ফিটিং হিসেবে লিখুন: "LED panel light 600×600, 40W, with driver"।'],
        ['The light source should not be replaceable as a separate lamp.', 'আলোর উৎস আলাদা বাতি হিসেবে বদলানোর মতো হওয়া চলবে না।'],
        ['Include mounting brackets or frame in the same package.', 'একই প্যাকেজে মাউন্টিং ব্র্যাকেট বা ফ্রেম রাখুন।']],
      docs: [['BSTI certificate where applicable', 'প্রযোজ্য হলে বিএসটিআই সনদ'], ['Certificate of origin', 'সার্টিফিকেট অব অরিজিন'], ['Product catalogue page', 'প্রোডাক্ট ক্যাটালগের পৃষ্ঠা']],
      mistake: ['Ordinary screw-in bulbs are not luminaires. Using this code for bulbs will be reassessed.', 'সাধারণ স্ক্রু-ইন বাল্ব লুমিনেয়ার নয়। বাল্বের জন্য এই কোড দিলে পুনর্মূল্যায়ন হবে।'],
      note: ['Chapter 94, Note 1(f) and heading 94.05 text', 'অধ্যায় ৯৪, নোট ১(চ) ও হেডিং ৯৪.০৫ এর টেক্সট'],
      wco: ['Heading 94.05 covers luminaires and lighting fittings of any material, including those with a permanently fixed light source.', 'হেডিং ৯৪.০৫ যেকোনো উপাদানের লুমিনেয়ার ও আলোর ফিটিংস কভার করে, স্থায়ী আলোর উৎসসহ।'],
      check: ['Check whether the LED can be removed and replaced like a bulb.', 'এলইডি বাল্বের মতো খুলে বদলানো যায় কিনা দেখুন।']
    },
    '8539.51.00': {
      why: ['Only fits LED modules: boards with LEDs and circuitry, sold for assembly into lamps or fittings, with no cap.', 'শুধু এলইডি মডিউলের জন্য: এলইডি ও সার্কিটসহ বোর্ড, বাতি বা ফিটিংসে সংযোজনের জন্য বিক্রি হয়, কোনো ক্যাপ নেই।'],
      steps: [['Goods must be bare modules without a cap or bulb housing.', 'পণ্য হতে হবে ক্যাপ বা বাল্ব হাউজিং ছাড়া খালি মডিউল।'],
        ['Invoice as "LED module, 9W, for lamp assembly" with the assembler as buyer.', 'ইনভয়েসে লিখুন "LED module, 9W, for lamp assembly", ক্রেতা হবে সংযোজনকারী প্রতিষ্ঠান।'],
        ['Bulk packing in trays, not retail boxes.', 'রিটেইল বক্স নয়, ট্রেতে বাল্ক প্যাকিং।']],
      docs: [['Industrial IRC or assembler registration', 'ইন্ডাস্ট্রিয়াল আইআরসি বা সংযোজনকারীর নিবন্ধন'], ['Bill of materials for the final lamp', 'চূড়ান্ত বাতির বিল অব ম্যাটেরিয়ালস']],
      mistake: ['This code does not apply to finished bulbs, even if they are shipped unpacked.', 'তৈরি বাল্ব প্যাক ছাড়া পাঠালেও এই কোড প্রযোজ্য নয়।'],
      note: ['Chapter 85, Note 12 (LED modules)', 'অধ্যায় ৮৫, নোট ১২ (এলইডি মডিউল)'],
      wco: ['LED modules are electrical light sources consisting of LEDs arranged in circuits, which may contain other elements, without a cap designed for fitting into a lamp holder.', 'এলইডি মডিউল হলো সার্কিটে সাজানো এলইডির আলোর উৎস, অন্য উপাদান থাকতে পারে, তবে হোল্ডারে লাগানোর ক্যাপ নেই।'],
      check: ['Confirm there is no cap and no outer bulb housing.', 'ক্যাপ ও বাইরের বাল্ব হাউজিং নেই তা নিশ্চিত করুন।']
    },
    '8541.41.00': {
      why: ['Low match. Applies to individual LED chips or diodes, not to anything that gives usable light on its own.', 'কম মিল। শুধু আলাদা এলইডি চিপ বা ডায়োডের জন্য, নিজে ব্যবহারযোগ্য আলো দেয় এমন পণ্যের জন্য নয়।'],
      steps: [['Only for loose diodes on reels or in bags for PCB assembly.', 'শুধু পিসিবি সংযোজনের জন্য রিল বা ব্যাগে থাকা আলাদা ডায়োড।'],
        ['Invoice by part number, e.g. "SMD LED 2835, 0.5W".', 'পার্ট নম্বর দিয়ে ইনভয়েস করুন, যেমন "SMD LED 2835, 0.5W"।']],
      docs: [['Datasheet with part number', 'পার্ট নম্বরসহ ডেটাশিট']],
      mistake: ['Not suitable for bulbs, modules or fittings.', 'বাল্ব, মডিউল বা ফিটিংসের জন্য উপযুক্ত নয়।'],
      note: ['Chapter 85, Note 12(a)', 'অধ্যায় ৮৫, নোট ১২(ক)'],
      wco: ['Subheading 8541.41 covers light-emitting diodes as discrete semiconductor devices.', 'সাবহেডিং ৮৫৪১.৪১ আলাদা সেমিকন্ডাক্টর ডিভাইস হিসেবে এলইডি কভার করে।'],
      check: ['Only use if goods are discrete diodes.', 'পণ্য আলাদা ডায়োড হলেই ব্যবহার করুন।']
    },
    '5208.52.00': {
      why: ['100% cotton woven fabric, printed, plain weave, around 120–140 g/m². That places it in 52.08 (≤ 200 g/m²), printed subheading .52.', '১০০% কটন ওভেন কাপড়, প্রিন্টেড, প্লেইন উইভ, প্রায় ১২০–১৪০ গ্রাম/বর্গমিটার। তাই এটি ৫২.০৮ (২০০ গ্রাম পর্যন্ত), প্রিন্টেড সাবহেডিং .৫২ এ পড়ে।'],
      steps: [['State fibre content, weave, weight and finish: "100% cotton, plain weave, 130 g/m², printed".', 'ফাইবার, উইভ, ওজন ও ফিনিশ লিখুন: "100% cotton, plain weave, 130 g/m², printed"।'],
        ['Attach a lab test or mill certificate for GSM and composition.', 'জিএসএম ও কম্পোজিশনের ল্যাব টেস্ট বা মিল সার্টিফিকেট দিন।'],
        ['Roll labels should match the invoice description.', 'রোল লেবেল ইনভয়েসের বর্ণনার সাথে মিলতে হবে।']],
      docs: [['Mill test certificate (GSM, composition)', 'মিল টেস্ট সার্টিফিকেট (জিএসএম, কম্পোজিশন)'], ['Certificate of origin', 'সার্টিফিকেট অব অরিজিন'], ['Packing list by roll', 'রোল অনুযায়ী প্যাকিং লিস্ট']],
      mistake: ['Leaving out the GSM. Customs will test a sample and may move it to 52.09.', 'জিএসএম উল্লেখ না করা। কাস্টমস নমুনা পরীক্ষা করে ৫২.০৯ এ নিতে পারে।'],
      note: ['Section XI, Note 2 and Chapter 52 subheading notes', 'সেকশন XI, নোট ২ এবং অধ্যায় ৫২ এর সাবহেডিং নোট'],
      wco: ['Heading 52.08 covers woven fabrics of cotton containing 85% or more cotton by weight, weighing not more than 200 g/m².', 'হেডিং ৫২.০৮ ওজনে ৮৫% বা বেশি তুলা এবং ২০০ গ্রাম/বর্গমিটার পর্যন্ত ওজনের কটন ওভেন কাপড় কভার করে।'],
      check: ['Match GSM and cotton % against the test report.', 'টেস্ট রিপোর্টের সাথে জিএসএম ও তুলার % মেলান।']
    },
    '5208.32.00': {
      why: ['Fits if the fabric is piece-dyed in a single colour rather than printed.', 'কাপড় প্রিন্ট না করে এক রঙে ডাই করা হলে এটি প্রযোজ্য।'],
      steps: [['Invoice as "100% cotton, plain weave, dyed, 130 g/m²".', 'ইনভয়েসে লিখুন "100% cotton, plain weave, dyed, 130 g/m²"।'],
        ['Swatch card should show solid colours only.', 'সোয়াচ কার্ডে শুধু সলিড রং থাকবে।']],
      docs: [['Mill test certificate', 'মিল টেস্ট সার্টিফিকেট'], ['Colour swatch card', 'কালার সোয়াচ কার্ড']],
      mistake: ['Printed patterns cannot be declared as dyed.', 'প্রিন্টেড প্যাটার্নকে ডাইড ঘোষণা করা যাবে না।'],
      note: ['Chapter 52, subheading note 1', 'অধ্যায় ৫২, সাবহেডিং নোট ১'],
      wco: ['Dyed fabric is dyed a single uniform colour throughout.', 'ডাইড কাপড় পুরোটা এক রঙে সমানভাবে রং করা।'],
      check: ['Look at the swatch: solid colour or print.', 'সোয়াচ দেখুন: সলিড রং নাকি প্রিন্ট।']
    },
    '5209.52.00': {
      why: ['Applies only if the fabric weighs more than 200 g/m², such as canvas or heavy twill prints.', 'শুধু কাপড়ের ওজন ২০০ গ্রাম/বর্গমিটারের বেশি হলে, যেমন ক্যানভাস বা ভারী টুইল প্রিন্ট।'],
      steps: [['Declare the tested GSM above 200.', 'পরীক্ষিত জিএসএম ২০০ এর বেশি ঘোষণা করুন।'], ['Keep the lab report with the bill of entry.', 'বিল অব এন্ট্রির সাথে ল্যাব রিপোর্ট রাখুন।']],
      docs: [['Lab test report (GSM)', 'ল্যাব টেস্ট রিপোর্ট (জিএসএম)']],
      mistake: ['Rates are the same as 52.08 here, so there is no reason to stretch the weight.', 'এখানে রেট ৫২.০৮ এর সমান, তাই ওজন নিয়ে টানাটানির কারণ নেই।'],
      note: ['Chapter 52, heading 52.09 text', 'অধ্যায় ৫২, হেডিং ৫২.০৯ এর টেক্সট'],
      wco: ['Heading 52.09 covers the same fabrics weighing more than 200 g/m².', 'হেডিং ৫২.০৯ একই কাপড় কভার করে যার ওজন ২০০ গ্রাম/বর্গমিটারের বেশি।'],
      check: ['Confirm the GSM on the test report.', 'টেস্ট রিপোর্টে জিএসএম নিশ্চিত করুন।']
    },
    '5208.12.00': {
      why: ['Only for unbleached greige fabric imported for further dyeing or printing. Lower duty applies because it is a raw input.', 'শুধু আরও ডাই বা প্রিন্টের জন্য আমদানি করা ব্লিচ না করা গ্রে কাপড়। কাঁচামাল বলে শুল্ক কম।'],
      steps: [['Goods must be unbleached and unprinted on arrival.', 'পৌঁছানোর সময় পণ্য ব্লিচ ও প্রিন্ট ছাড়া হতে হবে।'],
        ['Import under the dyeing or printing unit\'s industrial IRC.', 'ডাইং বা প্রিন্টিং ইউনিটের ইন্ডাস্ট্রিয়াল আইআরসিতে আমদানি করুন।']],
      docs: [['Industrial IRC', 'ইন্ডাস্ট্রিয়াল আইআরসি'], ['Mill test certificate', 'মিল টেস্ট সার্টিফিকেট']],
      mistake: ['Finished printed fabric cannot use this line.', 'তৈরি প্রিন্টেড কাপড় এই লাইনে আসবে না।'],
      note: ['Chapter 52, subheading note 1(a)', 'অধ্যায় ৫২, সাবহেডিং নোট ১(ক)'],
      wco: ['Unbleached fabric has not been bleached, dyed or printed.', 'আনব্লিচড কাপড় ব্লিচ, ডাই বা প্রিন্ট করা হয়নি।'],
      check: ['Physically unbleached? Then this line can apply.', 'সত্যিই আনব্লিচড? তাহলেই এই লাইন প্রযোজ্য।']
    },
    '8504.40.90': {
      why: ['A wall charger converts AC mains to DC for the phone. That makes it a static converter under 85.04, not a phone part.', 'ওয়াল চার্জার এসি থেকে ডিসি করে ফোনে দেয়। তাই এটি ৮৫.০৪ এর স্ট্যাটিক কনভার্টার, ফোনের যন্ত্রাংশ নয়।'],
      steps: [['Describe as "USB-C wall charger, 20W, input 100–240V AC, output 5V/9V DC".', 'লিখুন "USB-C wall charger, 20W, input 100–240V AC, output 5V/9V DC"।'],
        ['If a cable is packed with it for retail sale, it stays with the charger as a set.', 'রিটেইলের জন্য সাথে কেবল দেওয়া থাকলে সেটি চার্জারের সেট হিসেবেই থাকবে।']],
      docs: [['BSTI or BTRC requirements as applicable', 'প্রযোজ্য হলে বিএসটিআই বা বিটিআরসি শর্ত'], ['Certificate of origin', 'সার্টিফিকেট অব অরিজিন']],
      mistake: ['Splitting the cable value off on the invoice to change the code. A retail set is classified as one item.', 'কোড বদলাতে ইনভয়েসে কেবলের মূল্য আলাদা দেখানো। রিটেইল সেট একটি পণ্য হিসেবে শ্রেণিভুক্ত হয়।'],
      note: ['Section XVI, Note 3 and GIR 3(b) for retail sets', 'সেকশন XVI, নোট ৩ এবং রিটেইল সেটের জন্য জিআইআর ৩(খ)'],
      wco: ['Heading 85.04 includes static converters such as rectifiers and power supply units for data-processing and telecom equipment.', 'হেডিং ৮৫.০৪ এ রেক্টিফায়ার ও টেলিকম যন্ত্রের পাওয়ার সাপ্লাইসহ স্ট্যাটিক কনভার্টার অন্তর্ভুক্ত।'],
      check: ['Confirm input is AC mains and output is DC.', 'ইনপুট এসি এবং আউটপুট ডিসি তা নিশ্চিত করুন।']
    },
    '8544.42.00': {
      why: ['Only if you are importing cables alone, such as USB-C to USB-C cables with connectors fitted.', 'শুধু আলাদাভাবে কেবল আমদানি করলে, যেমন কানেক্টরসহ USB-C থেকে USB-C কেবল।'],
      steps: [['Invoice cables as a separate product with their own SKU.', 'কেবলকে আলাদা SKU সহ পৃথক পণ্য হিসেবে ইনভয়েস করুন।'], ['State length and rated voltage.', 'দৈর্ঘ্য ও রেটেড ভোল্টেজ লিখুন।']],
      docs: [['Certificate of origin', 'সার্টিফিকেট অব অরিজিন']],
      mistake: ['Not for chargers sold with a cable as a set.', 'কেবলসহ সেট হিসেবে বিক্রি হওয়া চার্জারের জন্য নয়।'],
      note: ['Chapter 85, heading 85.44 text', 'অধ্যায় ৮৫, হেডিং ৮৫.৪৪ এর টেক্সট'],
      wco: ['Heading 85.44 covers insulated wire and cable, with or without connectors.', 'হেডিং ৮৫.৪৪ কানেক্টরসহ বা ছাড়া ইনসুলেটেড তার ও কেবল কভার করে।'],
      check: ['Is the cable sold alone?', 'কেবল কি আলাদাভাবে বিক্রি হয়?']
    },
    '8507.60.00': {
      why: ['Only if the product holds a lithium-ion battery, as a power bank does. A plain wall charger has no battery.', 'শুধু পণ্যে লিথিয়াম-আয়ন ব্যাটারি থাকলে, যেমন পাওয়ার ব্যাংক। সাধারণ ওয়াল চার্জারে ব্যাটারি নেই।'],
      steps: [['State capacity in mAh and Wh.', 'ক্ষমতা mAh ও Wh এ লিখুন।'], ['Ship with UN38.3 and MSDS for dangerous goods handling.', 'বিপজ্জনক পণ্য পরিবহনের জন্য UN38.3 ও MSDS সহ পাঠান।']],
      docs: [['UN38.3 test summary', 'UN38.3 টেস্ট সামারি'], ['MSDS', 'এমএসডিএস']],
      mistake: ['Do not use for chargers without a battery.', 'ব্যাটারিবিহীন চার্জারের জন্য ব্যবহার করবেন না।'],
      note: ['Chapter 85, heading 85.07 text', 'অধ্যায় ৮৫, হেডিং ৮৫.০৭ এর টেক্সট'],
      wco: ['Heading 85.07 covers electric accumulators, including power banks consisting mainly of accumulators.', 'হেডিং ৮৫.০৭ বৈদ্যুতিক অ্যাকুমুলেটর কভার করে, মূলত ব্যাটারি দিয়ে তৈরি পাওয়ার ব্যাংকসহ।'],
      check: ['Is there a battery inside?', 'ভেতরে কি ব্যাটারি আছে?']
    },
    '8708.30.00': {
      why: ['Brake pads already bonded to a steel backing plate and made for a specific vehicle model are treated as motor vehicle brake parts.', 'স্টিল ব্যাকিং প্লেটে লাগানো এবং নির্দিষ্ট গাড়ির মডেলের জন্য তৈরি ব্রেক প্যাড মোটরযানের ব্রেক যন্ত্রাংশ হিসেবে গণ্য হয়।'],
      steps: [['Describe as "Disc brake pad set, mounted on backing plate, for Toyota Axio".', 'লিখুন "Disc brake pad set, mounted on backing plate, for Toyota Axio"।'],
        ['Include OEM or cross-reference part numbers.', 'ওইএম বা ক্রস-রেফারেন্স পার্ট নম্বর দিন।']],
      docs: [['Parts list with vehicle fitment', 'গাড়ির ফিটমেন্টসহ পার্টস লিস্ট'], ['Certificate of origin', 'সার্টিফিকেট অব অরিজিন']],
      mistake: ['Calling mounted pad sets "friction material" to move them to 68.13.', 'মাউন্টেড প্যাড সেটকে "friction material" বলে ৬৮.১৩ এ নেওয়া।'],
      note: ['Section XVII, Note 2(b) and Chapter 87 notes', 'সেকশন XVII, নোট ২(খ) এবং অধ্যায় ৮৭ এর নোট'],
      wco: ['Mounted brake linings are classified in 87.08. Unmounted linings and pads fall in 68.13.', 'মাউন্টেড ব্রেক লাইনিং ৮৭.০৮ এ যায়। আনমাউন্টেড লাইনিং ও প্যাড ৬৮.১৩ এ পড়ে।'],
      check: ['Is the friction pad bonded to a metal plate?', 'ফ্রিকশন প্যাড কি ধাতব প্লেটে লাগানো?']
    },
    '6813.81.00': {
      why: ['Fits unmounted brake linings and pads without asbestos: friction material blocks not yet fixed to a backing plate.', 'অ্যাসবেস্টসমুক্ত আনমাউন্টেড ব্রেক লাইনিং ও প্যাডের জন্য: ব্যাকিং প্লেটে না লাগানো ফ্রিকশন ব্লক।'],
      steps: [['Goods must arrive without a metal backing plate.', 'পণ্য ধাতব ব্যাকিং প্লেট ছাড়া আসতে হবে।'],
        ['Invoice as "Brake lining, non-asbestos, unmounted" with dimensions.', 'মাপসহ ইনভয়েস করুন "Brake lining, non-asbestos, unmounted"।'],
        ['Keep an asbestos-free test certificate.', 'অ্যাসবেস্টসমুক্ত টেস্ট সার্টিফিকেট রাখুন।']],
      docs: [['Asbestos-free test certificate', 'অ্যাসবেস্টসমুক্ত টেস্ট সার্টিফিকেট'], ['Technical drawing', 'টেকনিক্যাল ড্রয়িং']],
      mistake: ['Mounted pad sets do not qualify, whatever the invoice says.', 'ইনভয়েসে যাই লেখা থাকুক, মাউন্টেড প্যাড সেট এখানে আসবে না।'],
      note: ['Chapter 68, heading 68.13 and subheading notes', 'অধ্যায় ৬৮, হেডিং ৬৮.১৩ ও সাবহেডিং নোট'],
      wco: ['Heading 68.13 covers friction material and articles thereof, not mounted.', 'হেডিং ৬৮.১৩ আনমাউন্টেড ফ্রিকশন উপকরণ ও তার তৈরি পণ্য কভার করে।'],
      check: ['Check for a metal backing plate at examination.', 'পরীক্ষায় ধাতব ব্যাকিং প্লেট আছে কিনা দেখুন।']
    },
    '6813.89.00': {
      why: ['Low match. For other friction material such as sheets or rolls not shaped as brake linings.', 'কম মিল। ব্রেক লাইনিং আকারে নয় এমন শিট বা রোলের মতো অন্যান্য ফ্রিকশন উপকরণ।'],
      steps: [['Only for unshaped sheets, rolls or clutch facings.', 'শুধু আকারহীন শিট, রোল বা ক্লাচ ফেসিং।']],
      docs: [['Technical datasheet', 'টেকনিক্যাল ডেটাশিট']],
      mistake: ['Not for shaped brake pads.', 'আকার দেওয়া ব্রেক প্যাডের জন্য নয়।'],
      note: ['Chapter 68, subheading 6813.89', 'অধ্যায় ৬৮, সাবহেডিং ৬৮১৩.৮৯'],
      wco: ['Covers other friction material not elsewhere specified in 6813.81.', '৬৮১৩.৮১ এ উল্লেখ নেই এমন অন্যান্য ফ্রিকশন উপকরণ।'],
      check: ['Is the material shaped for brakes?', 'উপকরণ কি ব্রেকের আকারে তৈরি?']
    }
  };

  // Keyword sets for the mock AI finder: [keywords, candidates with confidence]
  const finderSets = [
    { k: ['led', 'bulb', 'lamp', 'light', 'বাল্ব', 'বাতি', 'লাইট'], c: [['8539.52.00', 92], ['9405.42.00', 61], ['8539.51.00', 34], ['8541.41.00', 8]], product: ['LED bulb 9W E27', 'এলইডি বাল্ব ৯ ওয়াট E27'] },
    { k: ['fabric', 'cotton', 'cloth', 'textile', 'কাপড়', 'কটন', 'থান'], c: [['5208.52.00', 88], ['5208.32.00', 54], ['5209.52.00', 31], ['5208.12.00', 12]], product: ['Printed cotton fabric 130 GSM', 'প্রিন্টেড কটন কাপড় ১৩০ জিএসএম'] },
    { k: ['charger', 'adapter', 'mobile', 'phone', 'usb', 'চার্জার', 'মোবাইল'], c: [['8504.40.90', 90], ['8544.42.00', 22], ['8507.60.00', 15]], product: ['USB-C wall charger 20W', 'USB-C ওয়াল চার্জার ২০ ওয়াট'] },
    { k: ['brake', 'pad', 'auto', 'car', 'vehicle', 'ব্রেক', 'প্যাড', 'গাড়ি'], c: [['8708.30.00', 79], ['6813.81.00', 68], ['6813.89.00', 18]], product: ['Disc brake pad set', 'ডিস্ক ব্রেক প্যাড সেট'] }
  ];

  const samples = [
    { key: 'led', label: ['LED bulb', 'এলইডি বাল্ব'], desc: ['LED bulb 9W, E27 screw cap, 230V, cool white, retail box', 'এলইডি বাল্ব ৯ ওয়াট, E27 স্ক্রু ক্যাপ, ২৩০ ভোল্ট, কুল হোয়াইট, রিটেইল বক্স'], mat: ['Plastic and aluminium', 'প্লাস্টিক ও অ্যালুমিনিয়াম'], use: ['Home lighting', 'বাসার আলো'] },
    { key: 'fabric', label: ['Cotton fabric', 'কটন কাপড়'], desc: ['100% cotton woven fabric, printed floral, plain weave, 130 GSM, 58 inch width', '১০০% কটন ওভেন কাপড়, ফ্লোরাল প্রিন্ট, প্লেইন উইভ, ১৩০ জিএসএম, ৫৮ ইঞ্চি চওড়া'], mat: ['Cotton', 'কটন'], use: ['Garment making', 'পোশাক তৈরি'] },
    { key: 'charger', label: ['Mobile charger', 'মোবাইল চার্জার'], desc: ['USB-C wall charger 20W for mobile phones, 100–240V input', 'মোবাইল ফোনের জন্য USB-C ওয়াল চার্জার ২০ ওয়াট, ১০০–২৪০ ভোল্ট ইনপুট'], mat: ['ABS plastic', 'এবিএস প্লাস্টিক'], use: ['Phone charging', 'ফোন চার্জ'] },
    { key: 'brake', label: ['Brake pads', 'ব্রেক প্যাড'], desc: ['Front disc brake pad set for Toyota Axio, ceramic, mounted on steel plate', 'টয়োটা এক্সিওর জন্য সামনের ডিস্ক ব্রেক প্যাড সেট, সিরামিক, স্টিল প্লেটে লাগানো'], mat: ['Ceramic friction material, steel', 'সিরামিক ফ্রিকশন উপকরণ, স্টিল'], use: ['Car brakes', 'গাড়ির ব্রেক'] }
  ];

  const origins = ['China', 'India', 'Vietnam', 'Thailand', 'Turkey', 'Japan', 'Malaysia', 'Indonesia'];

  const costRows = [
    { id: 'r1', name: 'LED bulb 9W E27', img: 'led', code: '8539.52.00', cands: ['8539.52.00', '9405.42.00', '8539.51.00'], qty: 20000, unit: 'pcs', price: 0.42, term: 'CFR', freight: 0, ins: 84, rate: 122.5, lc: 4200, cnf: 18000, transport: 14000, other: 3500 },
    { id: 'r2', name: 'Printed cotton fabric 130 GSM', img: 'fabric', code: '5208.52.00', cands: ['5208.52.00', '5208.32.00', '5209.52.00'], qty: 15000, unit: 'm', price: 1.85, term: 'CIF', freight: 0, ins: 0, rate: 122.5, lc: 11100, cnf: 22000, transport: 16000, other: 0 },
    { id: 'r3', name: 'Disc brake pad set', img: 'brake', code: '8708.30.00', cands: ['8708.30.00', '6813.81.00'], qty: 1200, unit: 'set', price: 6.2, term: 'FOB', freight: 650, ins: 79, rate: 122.5, lc: 3000, cnf: 15000, transport: 9000, other: 2000 }
  ];

  const recentSearches = [
    { q: ['LED bulb 9W E27', 'এলইডি বাল্ব ৯ ওয়াট E27'], code: '8539.52.00', conf: 92, when: ['Today, 11:20', 'আজ, ১১:২০'] },
    { q: ['USB-C wall charger 20W', 'USB-C ওয়াল চার্জার ২০ ওয়াট'], code: '8504.40.90', conf: 90, when: ['Yesterday', 'গতকাল'] },
    { q: ['Printed cotton fabric', 'প্রিন্টেড কটন কাপড়'], code: '5208.52.00', conf: 88, when: ['16 Dec', '১৬ ডিসে'] },
    { q: ['Disc brake pad set', 'ডিস্ক ব্রেক প্যাড সেট'], code: '8708.30.00', conf: 79, when: ['14 Dec', '১৪ ডিসে'] }
  ];

  const recentCostings = [
    { name: ['Shipment CN-2412 · LED lights', 'চালান CN-2412 · এলইডি লাইট'], total: 1622540, items: 3, when: ['Today', 'আজ'] },
    { name: ['Fabric order, Guangzhou', 'কাপড়ের অর্ডার, গুয়াংজু'], total: 4318200, items: 2, when: ['12 Dec', '১২ ডিসে'] },
    { name: ['Brake pads, Chennai supplier', 'ব্রেক প্যাড, চেন্নাই সাপ্লায়ার'], total: 1091450, items: 1, when: ['8 Dec', '৮ ডিসে'] }
  ];

  const savedProducts = [
    { name: ['LED bulb 9W E27', 'এলইডি বাল্ব ৯ ওয়াট E27'], code: '8539.52.00', img: 'led' },
    { name: ['USB-C charger 20W', 'USB-C চার্জার ২০ ওয়াট'], code: '8504.40.90', img: 'charger' },
    { name: ['Printed cotton 130 GSM', 'প্রিন্টেড কটন ১৩০ জিএসএম'], code: '5208.52.00', img: 'fabric' },
    { name: ['Disc brake pad set', 'ডিস্ক ব্রেক প্যাড সেট'], code: '8708.30.00', img: 'brake' }
  ];

  const tariffUpdates = [
    { code: '8539.52.00', t: ['SD on LED lamps cut from 10% to 0%', 'এলইডি ল্যাম্পে এসডি ১০% থেকে ০%'] },
    { code: '9405.42.00', t: ['SD on LED fittings cut from 30% to 20%', 'এলইডি ফিটিংসে এসডি ৩০% থেকে ২০%'] },
    { code: '8415.10.00', t: ['SD on air conditioners cut from 30% to 20%', 'এয়ার কন্ডিশনারে এসডি ৩০% থেকে ২০%'] },
    { code: '5208.52.00', t: ['SD on printed cotton fabric removed', 'প্রিন্টেড কটন কাপড়ে এসডি প্রত্যাহার'] }
  ];

  const team = [
    { name: 'Arif Hossain', email: 'arif@meghnatraders.com.bd', role: 'owner', status: 'active', last: ['Online now', 'এখন অনলাইনে'] },
    { name: 'Nusrat Jahan', email: 'nusrat@meghnatraders.com.bd', role: 'staff', status: 'active', last: ['2 hours ago', '২ ঘণ্টা আগে'] },
    { name: 'Tanvir Ahmed', email: 'tanvir@meghnatraders.com.bd', role: 'staff', status: 'active', last: ['Yesterday', 'গতকাল'] },
    { name: 'Farhana Akter', email: 'farhana.cnf@gmail.com', role: 'staff', status: 'invited', last: ['Invite sent 17 Dec', 'আমন্ত্রণ পাঠানো ১৭ ডিসে'] }
  ];

  return { SRC, sections, chapters, lines, info, finderSets, samples, origins, costRows, recentSearches, recentCostings, savedProducts, tariffUpdates, team };
})();
