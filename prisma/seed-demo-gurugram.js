import 'dotenv/config';
import { prisma } from '../src/core/database/prisma.js';

function getTodayUtcDate() {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10);
  return new Date(`${ymd}T00:00:00.000Z`);
}

function round2(num) {
  return Number(Number(num).toFixed(2));
}

function toQualityGradeEnum(gradeCode) {
  const normalized = String(gradeCode || 'GRADE_A').toUpperCase();
  if (['GRADE_A', 'GRADE_B', 'GRADE_C', 'EXPORT', 'ORGANIC'].includes(normalized)) {
    return normalized;
  }
  if (normalized.includes('BROKEN') || normalized === 'FAQ') {
    return 'GRADE_B';
  }
  if (normalized.includes('EXPORT') || normalized.includes('SUPER')) {
    return 'EXPORT';
  }
  return 'GRADE_A';
}

const HUBS = [
  {
    code: 'KTC-GUR-SOHNA',
    name: 'KTC Sohna Road Hub',
    translations: { en: 'KTC Sohna Road Hub', hi: 'केटीसी सोहना रोड हब' },
    addressLine: 'Plot 14, Subhash Chowk Agri Plaza, Sector 48, Sohna Road',
    cityOrTown: 'Gurugram',
    district: 'Gurugram',
    state: 'Haryana',
    pinCode: '122018',
    contactPhone: '+911244011101',
    operatingHours: '07:00 AM - 07:00 PM',
    latitude: 28.4211,
    longitude: 77.0389,
    inDeliveryRadius: true,
    metadata: { zone: 'Central Gurugram', gateCount: 4, weighbridgeCapacityTon: 60 },
  },
  {
    code: 'KTC-GUR-DLF',
    name: 'KTC Cyber City & Udyog Vihar Hub',
    translations: { en: 'KTC Cyber City & Udyog Vihar Hub', hi: 'केटीसी साइबर सिटी व उद्योग विहार हब' },
    addressLine: 'Phase 3 Industrial Mandi Complex, Udyog Vihar',
    cityOrTown: 'Gurugram',
    district: 'Gurugram',
    state: 'Haryana',
    pinCode: '122016',
    contactPhone: '+911244011102',
    operatingHours: '07:00 AM - 07:00 PM',
    latitude: 28.5015,
    longitude: 77.0812,
    inDeliveryRadius: true,
    metadata: { zone: 'North Gurugram', gateCount: 3, weighbridgeCapacityTon: 40 },
  },
  {
    code: 'KTC-GUR-MANESAR',
    name: 'KTC Manesar Agri-Mandi Hub',
    translations: { en: 'KTC Manesar Agri-Mandi Hub', hi: 'केटीसी मानेसर कृषि-मंडी हब' },
    addressLine: 'Sector 1 Institutional Agri Park, IMT Manesar',
    cityOrTown: 'Manesar',
    district: 'Gurugram',
    state: 'Haryana',
    pinCode: '122052',
    contactPhone: '+911244011103',
    operatingHours: '07:00 AM - 07:00 PM',
    latitude: 28.3547,
    longitude: 76.9355,
    inDeliveryRadius: true,
    metadata: { zone: 'Southwest Gurugram', gateCount: 5, weighbridgeCapacityTon: 80 },
  },
  {
    code: 'KTC-GUR-PATAUDI',
    name: 'KTC Pataudi Road Mandi Hub',
    translations: { en: 'KTC Pataudi Road Mandi Hub', hi: 'केटीसी पटौदी रोड मंडी हब' },
    addressLine: 'Farrukhnagar-Pataudi Logistics Corridor, Near Anaj Mandi',
    cityOrTown: 'Farrukhnagar',
    district: 'Gurugram',
    state: 'Haryana',
    pinCode: '122506',
    contactPhone: '+911244011104',
    operatingHours: '07:00 AM - 07:00 PM',
    latitude: 28.4480,
    longitude: 76.8240,
    inDeliveryRadius: true,
    metadata: { zone: 'West Gurugram Corridor', gateCount: 4, weighbridgeCapacityTon: 60 },
  },
  {
    code: 'KTC-GUR-SOHNA-OUT',
    name: 'KTC Tauru-Sohna Outer Hub',
    translations: { en: 'KTC Tauru-Sohna Outer Hub', hi: 'केटीसी तावडू-सोहना आउटर हब' },
    addressLine: 'Tauru-Sohna Highway Agri Yard, Nuh Border',
    cityOrTown: 'Tauru',
    district: 'Nuh',
    state: 'Haryana',
    pinCode: '122105',
    contactPhone: '+911244011105',
    operatingHours: '07:00 AM - 07:00 PM',
    latitude: 28.2085,
    longitude: 76.9492,
    inDeliveryRadius: false,
    metadata: { zone: 'Outer Tauru-Sohna', gateCount: 3, weighbridgeCapacityTon: 50 },
  },
];

const CATEGORIES = [
  {
    key: 'grains',
    slug: 'grains',
    slugAliases: ['cereals-grains', 'grains'],
    name: 'Grains',
    translations: { en: 'Grains', hi: 'अनाज' },
    icon: 'wheat',
    displayOrder: 1,
  },
  {
    key: 'vegetables',
    slug: 'vegetables',
    slugAliases: ['fresh-vegetables-fruits', 'vegetables'],
    name: 'Vegetables',
    translations: { en: 'Vegetables', hi: 'सब्ज़ियाँ' },
    icon: 'sprout',
    displayOrder: 2,
  },
  {
    key: 'pulses',
    slug: 'pulses',
    slugAliases: ['pulses'],
    name: 'Pulses',
    translations: { en: 'Pulses', hi: 'दालें' },
    icon: 'bean',
    displayOrder: 3,
  },
  {
    key: 'oilseeds',
    slug: 'oilseeds',
    slugAliases: ['oilseeds'],
    name: 'Oilseeds',
    translations: { en: 'Oilseeds', hi: 'तिलहन' },
    icon: 'droplet',
    displayOrder: 4,
  },
];

const CROPS_AND_VARIETIES = [
  {
    categoryKey: 'grains',
    slug: 'wheat',
    name: 'Wheat',
    translations: { en: 'Wheat', hi: 'गेहूँ' },
    botanicalName: 'Triticum aestivum',
    perishabilityType: 'NON_PERISHABLE',
    shelfLifeDays: 180,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 12.0,
    varieties: [
      {
        slug: 'sharbati-lokwan',
        name: 'Sharbati Lokwan',
        translations: { en: 'Sharbati Lokwan', hi: 'शरबती लोकवन' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Golden lustrous Sharbati Lokwan wheat known for sweet taste, soft chapatis, and low moisture storage stability.',
        descriptionHi:
          'सुनहरे दाने वाला शरबती लोकवन गेहूँ, मीठे स्वाद और नरम रोटी के लिए प्रसिद्ध।',
        originRegion: 'Sehore & South Haryana Belt',
        packagingSpec: '50 kg PP Woven Sack',
        curingLabel: 'Sun-Dried & Machine Cleaned',
        customSpecs: [
          { label: 'Moisture', value: '≤ 12%', icon: 'moisture' },
          { label: 'Protein', value: '12.5%', icon: 'nutrition' },
          { label: 'Foreign Matter', value: '≤ 1%', icon: 'purity' },
          { label: 'Grain Boldness', value: 'High', icon: 'grade' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 12,
            maxForeignMatterPercent: 1,
            notes: 'Bold amber grains, zero shriveled kernels, high gluten strength',
          },
          {
            code: 'GRADE_B',
            label: 'Grade B (Standard)',
            labelHi: 'ग्रेड B (मानक)',
            maxMoisturePercent: 13,
            maxForeignMatterPercent: 1.5,
            notes: 'Fair average milling quality suitable for chakki atta',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 2750, consumerSellRate: 3060, trend: 'UP', apmcDelta: 85, moisturePercent: 11.2, farmerDisplayName: 'Kisan Vikas FPO, Sohna' },
          { gradeCode: 'GRADE_B', farmerBuyRate: 2520, consumerSellRate: 2800, trend: 'STABLE', apmcDelta: 40, moisturePercent: 12.1, farmerDisplayName: 'Meghraj Agro Collective, Pataudi' },
        ],
      },
      {
        slug: 'hd-2967-premium',
        name: 'HD-2967 Premium',
        translations: { en: 'HD-2967 Premium', hi: 'एचडी-2967 प्रीमियम' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'High-yielding Haryana & Punjab HD-2967 wheat lot, cleaned and graded for flour mills and bulk wholesale.',
        descriptionHi:
          'हरियाणा और पंजाब का उच्च गुणवत्ता वाला एचडी-2967 गेहूँ, साफ एवं ग्रेडेड।',
        originRegion: 'Gurugram & Rewari Plains',
        packagingSpec: '50 kg Jute / PP Bag',
        curingLabel: 'Silo Conditioned',
        customSpecs: [
          { label: 'Moisture', value: '≤ 12%', icon: 'moisture' },
          { label: 'Protein', value: '12.2%', icon: 'nutrition' },
          { label: 'Foreign Matter', value: '≤ 1%', icon: 'purity' },
          { label: 'Grain Boldness', value: 'High', icon: 'grade' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 12,
            maxForeignMatterPercent: 1,
            notes: 'Uniform hard amber wheat kernels',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 2680, consumerSellRate: 2980, trend: 'UP', apmcDelta: 65, moisturePercent: 11.5, farmerDisplayName: 'Rao Farms, Manesar' },
        ],
      },
    ],
  },
  {
    categoryKey: 'grains',
    slug: 'rice-paddy',
    name: 'Rice (Paddy)',
    translations: { en: 'Rice (Paddy)', hi: 'चावल / धान' },
    botanicalName: 'Oryza sativa',
    perishabilityType: 'NON_PERISHABLE',
    shelfLifeDays: 365,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 25, QUINTAL: 100 },
    standardMoistureThreshold: 12.0,
    varieties: [
      {
        slug: '1121-basmati-rice',
        name: '1121 Basmati Rice',
        translations: { en: '1121 Basmati Rice', hi: '1121 बासमती चावल' },
        unitConversions: { KG: 1, BAG: 25, QUINTAL: 100 },
        description:
          'Aged extra-long grain 1121 Basmati Rice (8.3mm+ uncooked length) with rich aroma and fluffy non-sticky elongation.',
        descriptionHi:
          '12 महीने पुराना 1121 बासमती चावल, 8.3 मिमी+ लंबा दाना और बेहतरीन खुशबू।',
        originRegion: 'Karnal & Sonipat Belt, Haryana',
        packagingSpec: '25 kg Breathable BOPP Bag',
        curingLabel: '12 Months Aged',
        customSpecs: [
          { label: 'Grain Length', value: '8.3mm+', icon: 'size' },
          { label: 'Moisture', value: '≤ 12%', icon: 'moisture' },
          { label: 'Aging', value: '12 Months', icon: 'shelf_life' },
          { label: 'Broken', value: '≤ 5%', icon: 'purity' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 12,
            maxForeignMatterPercent: 0.5,
            notes: 'Aged 12+ months, zero chalkiness, export-grade sortex clean',
          },
          {
            code: 'BROKEN_5',
            label: '5% Broken',
            labelHi: '5% टूटा हुआ',
            maxMoisturePercent: 13.5,
            maxForeignMatterPercent: 1,
            notes: 'Up to 5% broken grains allowed, clean sortex milled',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 7850, consumerSellRate: 8850, trend: 'UP', apmcDelta: 150, moisturePercent: 11.4, farmerDisplayName: 'Karnal Basmati Growers FPO' },
          { gradeCode: 'BROKEN_5', farmerBuyRate: 5200, consumerSellRate: 5850, trend: 'STABLE', apmcDelta: 75, moisturePercent: 12.6, farmerDisplayName: 'Indri Rice Cooperative' },
        ],
      },
      {
        slug: 'pusa-1509-steam',
        name: 'Pusa 1509 Steam',
        translations: { en: 'Pusa 1509 Steam', hi: 'पूसा 1509 स्टीम' },
        unitConversions: { KG: 1, BAG: 25, QUINTAL: 100 },
        description:
          'Early-maturing aromatic Pusa 1509 Steam Basmati rice ideal for HORECA kitchens and retail packagers.',
        descriptionHi:
          'सुगंधित पूसा 1509 स्टीम बासमती, होटल व थोक बिक्री के लिए उपयुक्त।',
        originRegion: 'Panipat & Kurukshetra, Haryana',
        packagingSpec: '25 kg PP Woven Sack',
        curingLabel: 'Steam Cured & Sortex Clean',
        customSpecs: [
          { label: 'Grain Length', value: '8.1mm+', icon: 'size' },
          { label: 'Moisture', value: '≤ 12%', icon: 'moisture' },
          { label: 'Aging', value: '9 Months', icon: 'shelf_life' },
          { label: 'Broken', value: '≤ 3%', icon: 'purity' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 12,
            maxForeignMatterPercent: 0.5,
            notes: 'Silky steam finish, uniform white slender grain',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 6400, consumerSellRate: 7180, trend: 'UP', apmcDelta: 90, moisturePercent: 11.6, farmerDisplayName: 'Panipat Grain Producers' },
        ],
      },
    ],
  },
  {
    categoryKey: 'vegetables',
    slug: 'onion',
    name: 'Onion',
    translations: { en: 'Onion', hi: 'प्याज' },
    botanicalName: 'Allium cepa',
    perishabilityType: 'PERISHABLE',
    shelfLifeDays: 45,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 14.0,
    varieties: [
      {
        slug: 'nashik-red-onion-45-55mm',
        name: 'Nashik Red Onion (45-55mm)',
        translations: { en: 'Nashik Red Onion (45-55mm)', hi: 'नासिक लाल प्याज (45-55 मिमी)' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Tight-skinned pungent Nashik Red onions (45-55mm calibre), shade-cured for 45-day transit and shelf stability.',
        descriptionHi:
          'गहरे लाल रंग और पक्की परत वाला नासिक प्याज (45-55 मिमी), 45 दिन की शेल्फ लाइफ।',
        originRegion: 'Lasalgaon / Nashik & Mewat Belt',
        packagingSpec: '50 kg Ventilated Mesh Bag',
        curingLabel: 'Shade Dried',
        customSpecs: [
          { label: 'Size', value: '45-55mm', icon: 'size' },
          { label: 'Curing', value: 'Shade Dried', icon: 'curing' },
          { label: 'Moisture', value: '≤ 14%', icon: 'moisture' },
          { label: 'Shelf Life', value: '45 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 14,
            maxForeignMatterPercent: 0.5,
            notes: 'Single-heart firm bulbs 45-55mm, dry papery outer skin',
          },
          {
            code: 'GRADE_B',
            label: 'Grade B (Standard)',
            labelHi: 'ग्रेड B (मानक)',
            maxMoisturePercent: 15,
            maxForeignMatterPercent: 1,
            notes: 'Mixed 35-45mm bulbs, zero sprouting or soft rot',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 2450, consumerSellRate: 2760, trend: 'UP', apmcDelta: 110, moisturePercent: 13.2, farmerDisplayName: 'Lasalgaon Onion FPO' },
          { gradeCode: 'GRADE_B', farmerBuyRate: 2100, consumerSellRate: 2360, trend: 'STABLE', apmcDelta: 35, moisturePercent: 13.9, farmerDisplayName: 'Alwar Krishi Samiti' },
        ],
      },
      {
        slug: 'garhwa-medium-red',
        name: 'Garhwa Medium Red',
        translations: { en: 'Garhwa Medium Red', hi: 'गढ़वा मध्यम लाल प्याज' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Crisp medium-size red onions harvested fresh and shade-cured for retail kirana and mandis.',
        descriptionHi:
          'ताजा कटाई वाला मध्यम आकार का लाल प्याज, दैनिक थोक मांग के लिए उपयुक्त।',
        originRegion: 'Alwar & Nuh Foothills',
        packagingSpec: '50 kg Leno Mesh Sack',
        curingLabel: 'Shade Dried',
        customSpecs: [
          { label: 'Size', value: '40-50mm', icon: 'size' },
          { label: 'Curing', value: 'Shade Dried', icon: 'curing' },
          { label: 'Moisture', value: '≤ 14%', icon: 'moisture' },
          { label: 'Shelf Life', value: '40 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 14,
            maxForeignMatterPercent: 0.5,
            notes: 'Clean dry neck closure, uniform red hue',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 2250, consumerSellRate: 2520, trend: 'STABLE', apmcDelta: 45, moisturePercent: 13.4, farmerDisplayName: 'Mewat Kisan Mandal' },
        ],
      },
    ],
  },
  {
    categoryKey: 'vegetables',
    slug: 'tomato',
    name: 'Tomato',
    translations: { en: 'Tomato', hi: 'टमाटर' },
    botanicalName: 'Solanum lycopersicum',
    perishabilityType: 'PERISHABLE',
    shelfLifeDays: 7,
    baseUnit: 'KG',
    unitConversions: { KG: 1, CRATE: 25, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 94.0,
    varieties: [
      {
        slug: 'himsona-hybrid',
        name: 'Himsona Hybrid',
        translations: { en: 'Himsona Hybrid', hi: 'हिमसोना हाइब्रिड' },
        unitConversions: { KG: 1, CRATE: 25, QUINTAL: 100 },
        description:
          'Thick-walled glossy red Himsona hybrid tomatoes packed in ventilated 25kg plastic crates for long-haul freshness.',
        descriptionHi:
          'मोटे छिलके वाला चमकदार लाल हिमसोना हाइब्रिड टमाटर, 25 किग्रा क्रेट पैकिंग।',
        originRegion: 'Sonipat & Solan Valley',
        packagingSpec: '25 kg Ventilated Crates',
        curingLabel: 'Field Harvested & Pre-Cooled',
        customSpecs: [
          { label: 'Firmness', value: 'Export Firm', icon: 'grade' },
          { label: 'Brix', value: '4.8+', icon: 'nutrition' },
          { label: 'Packing', value: '25kg Crates', icon: 'packaging' },
          { label: 'Shelf Life', value: '7 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: null,
            maxForeignMatterPercent: 0.2,
            notes: 'Firm breaker-red fruits, 70-90g uniform size, zero bruising',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 2200, consumerSellRate: 2490, trend: 'UP', apmcDelta: 120, moisturePercent: 92.5, farmerDisplayName: 'Yamuna Fresh Veg FPO' },
        ],
      },
      {
        slug: 'desi-round-fresh',
        name: 'Desi Round Fresh',
        translations: { en: 'Desi Round Fresh', hi: 'देसी गोल टमाटर' },
        unitConversions: { KG: 1, CRATE: 25, QUINTAL: 100 },
        description:
          'Tangy juice-rich Desi round tomatoes harvested at dawn and delivered straight to Gurugram KTC hubs.',
        descriptionHi:
          'रसदार और खट्टापन लिए ताजा देसी टमाटर, सीधे खेत से हब पर उपलब्ध।',
        originRegion: 'Pataudi & Jhajjar Farms',
        packagingSpec: '25 kg Ventilated Crates',
        curingLabel: 'Morning Harvest',
        customSpecs: [
          { label: 'Firmness', value: 'Farm Fresh Firm', icon: 'grade' },
          { label: 'Brix', value: '4.6+', icon: 'nutrition' },
          { label: 'Packing', value: '25kg Crates', icon: 'packaging' },
          { label: 'Shelf Life', value: '6 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: null,
            maxForeignMatterPercent: 0.5,
            notes: 'Vibrant red tangy desi variety, blemish-free',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 1950, consumerSellRate: 2200, trend: 'DOWN', apmcDelta: -30, moisturePercent: 93.0, farmerDisplayName: 'Jhajjar Horti Collective' },
        ],
      },
    ],
  },
  {
    categoryKey: 'vegetables',
    slug: 'potato',
    name: 'Potato',
    translations: { en: 'Potato', hi: 'आलू' },
    botanicalName: 'Solanum tuberosum',
    perishabilityType: 'PERISHABLE',
    shelfLifeDays: 30,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 80.0,
    varieties: [
      {
        slug: 'jyoti-grade-a',
        name: 'Jyoti Grade A',
        translations: { en: 'Jyoti Grade A', hi: 'ज्योति ग्रेड A आलू' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Washed soil-free Jyoti table potatoes with smooth skin, 50mm+ uniform size, and clean eyes.',
        descriptionHi:
          'धुला हुआ मिट्टी-रहित ज्योति आलू (50 मिमी+ साइज), दैनिक रसोई उपयोग के लिए।',
        originRegion: 'Agra & Kurukshetra Belt',
        packagingSpec: '50 kg Jute / Raschel Bag',
        curingLabel: 'Soil-Free Washed',
        customSpecs: [
          { label: 'Size', value: '50mm+', icon: 'size' },
          { label: 'Dry Matter', value: '20%', icon: 'nutrition' },
          { label: 'Condition', value: 'Soil-Free Washed', icon: 'purity' },
          { label: 'Shelf Life', value: '30 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: null,
            maxForeignMatterPercent: 0.5,
            notes: '50mm+ oval tubers, zero greening or cuts',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 1650, consumerSellRate: 1860, trend: 'STABLE', apmcDelta: 30, moisturePercent: 79.0, farmerDisplayName: 'Agra Potato Cooperative' },
        ],
      },
      {
        slug: 'chipsona-1',
        name: 'Chipsona-1',
        translations: { en: 'Chipsona-1', hi: 'चिपसोना-1 आलू' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Low-sugar high-dry-matter (21%) Chipsona-1 potatoes preferred for crispy fries, chips, and premium table cooking.',
        descriptionHi:
          'कम शुगर और 21% ड्राई मैटर वाला चिपसोना-1 आलू, चिप्स व फ्राई के लिए श्रेष्ठ।',
        originRegion: 'Hapur & Meerut Belt',
        packagingSpec: '50 kg Breathable Bag',
        curingLabel: 'Dry Graded & Soil-Free',
        customSpecs: [
          { label: 'Size', value: '50mm+', icon: 'size' },
          { label: 'Dry Matter', value: '21%', icon: 'nutrition' },
          { label: 'Condition', value: 'Soil-Free Washed', icon: 'purity' },
          { label: 'Shelf Life', value: '30 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: null,
            maxForeignMatterPercent: 0.5,
            notes: 'High solids 21%, low reducing sugar',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 1850, consumerSellRate: 2080, trend: 'UP', apmcDelta: 55, moisturePercent: 78.2, farmerDisplayName: 'Doab Krishi Produce FPO' },
        ],
      },
    ],
  },
  {
    categoryKey: 'pulses',
    slug: 'chana-gram',
    name: 'Chana / Gram',
    translations: { en: 'Chana / Gram', hi: 'चना' },
    botanicalName: 'Cicer arietinum',
    perishabilityType: 'NON_PERISHABLE',
    shelfLifeDays: 180,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 11.0,
    varieties: [
      {
        slug: 'desi-bold-chana',
        name: 'Desi Bold Chana',
        translations: { en: 'Desi Bold Chana', hi: 'देसी बोल्ड चना' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Machine-cleaned bold brown Desi Chana with ≤11% moisture and zero stone/dust contamination.',
        descriptionHi:
          'मशीन से साफ किया गया मोटा देसी चना, 11% से कम नमी और कंकड़ रहित।',
        originRegion: 'Bhiwani & Churu Belt',
        packagingSpec: '50 kg HDPE Bag',
        curingLabel: 'Sortex Cleaned',
        customSpecs: [
          { label: 'Count', value: '42-44/100g', icon: 'size' },
          { label: 'Moisture', value: '≤ 11%', icon: 'moisture' },
          { label: 'Cleanliness', value: 'Zero Stones Cleaned', icon: 'purity' },
          { label: 'Shelf Life', value: '180 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 11,
            maxForeignMatterPercent: 0.5,
            notes: 'Bold brown seed coat, zero weevil damage',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 5900, consumerSellRate: 6580, trend: 'UP', apmcDelta: 95, moisturePercent: 10.4, farmerDisplayName: 'Bhiwani Pulses FPO' },
        ],
      },
      {
        slug: 'kabuli-dollar',
        name: 'Kabuli Dollar',
        translations: { en: 'Kabuli Dollar', hi: 'काबुली डॉलर चना' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Extra-large creamy white Kabuli Dollar chickpeas (42-44 count/100g) calibrated for HORECA and export.',
        descriptionHi:
          'बड़ा क्रीम सफेद काबुली डॉलर चना (42-44 दाने/100 ग्रा.), प्रीमियम पैकिंग।',
        originRegion: 'Malwa Plateau, MP',
        packagingSpec: '50 kg Laminated Bag',
        curingLabel: 'Gravity Graded',
        customSpecs: [
          { label: 'Count', value: '42-44/100g', icon: 'size' },
          { label: 'Moisture', value: '≤ 11%', icon: 'moisture' },
          { label: 'Cleanliness', value: 'Zero Stones Cleaned', icon: 'purity' },
          { label: 'Shelf Life', value: '180 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 11,
            maxForeignMatterPercent: 0.25,
            notes: '42-44 count/100g, uniform ivory color',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 9400, consumerSellRate: 10450, trend: 'STABLE', apmcDelta: 120, moisturePercent: 10.2, farmerDisplayName: 'Malwa Kabuli Growers' },
        ],
      },
    ],
  },
  {
    categoryKey: 'pulses',
    slug: 'tur-arhar-dal',
    name: 'Tur / Arhar Dal',
    translations: { en: 'Tur / Arhar Dal', hi: 'अरहर / तूर दाल' },
    botanicalName: 'Cajanus cajan',
    perishabilityType: 'NON_PERISHABLE',
    shelfLifeDays: 180,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 11.0,
    varieties: [
      {
        slug: 'unpolished-premium-tur',
        name: 'Unpolished Premium Tur',
        translations: { en: 'Unpolished Premium Tur', hi: 'बिना पॉलिश प्रीमियम तूर दाल' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Natural oil-free and chemical-free unpolished Arhar/Tur dal retaining full protein and farm-fresh cooking aroma.',
        descriptionHi:
          'प्राकृतिक बिना पॉलिश अरहर दाल, 99.5% शुद्धता और भरपूर प्रोटीन।',
        originRegion: 'Latur & Bundelkhand',
        packagingSpec: '50 kg Food-Grade Sack',
        curingLabel: 'Unpolished Natural Split',
        customSpecs: [
          { label: 'Processing', value: 'Unpolished Natural', icon: 'curing' },
          { label: 'Moisture', value: '≤ 11%', icon: 'moisture' },
          { label: 'Purity', value: '99.5%', icon: 'purity' },
          { label: 'Shelf Life', value: '180 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 11,
            maxForeignMatterPercent: 0.5,
            notes: 'Zero artificial oil or marble powder polish',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 10800, consumerSellRate: 11980, trend: 'UP', apmcDelta: 180, moisturePercent: 10.5, farmerDisplayName: 'Bundelkhand Dal Producers' },
        ],
      },
    ],
  },
  {
    categoryKey: 'oilseeds',
    slug: 'mustard',
    name: 'Mustard',
    translations: { en: 'Mustard', hi: 'सरसों' },
    botanicalName: 'Brassica juncea',
    perishabilityType: 'NON_PERISHABLE',
    shelfLifeDays: 180,
    baseUnit: 'KG',
    unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
    standardMoistureThreshold: 8.0,
    varieties: [
      {
        slug: 'black-bold-mustard',
        name: 'Black Bold Mustard (42% Oil)',
        translations: { en: 'Black Bold Mustard (42% Oil)', hi: 'काली बोल्ड सरसों (42% तेल)' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'High-oil lab-tested (42%+) Rewari & Alwar Black Mustard seed cured to ≤8% moisture for kachi ghani expellers.',
        descriptionHi:
          'रेवाड़ी-अलवर की 42%+ तेल वाली काली सरसों, कच्ची घानी पेराई के लिए उत्तम।',
        originRegion: 'Rewari & Bharatpur Belt',
        packagingSpec: '50 kg Moisture-Lock PP Sack',
        curingLabel: 'Sun-Cured Lab Tested',
        customSpecs: [
          { label: 'Oil Content', value: '42%+', icon: 'nutrition' },
          { label: 'Moisture', value: '≤ 8%', icon: 'moisture' },
          { label: 'Foreign Matter', value: '≤ 1%', icon: 'purity' },
          { label: 'Shelf Life', value: '180 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 8,
            maxForeignMatterPercent: 1,
            notes: '42%+ oil recovery verified on NMR moisture/oil analyzer',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 5850, consumerSellRate: 6490, trend: 'UP', apmcDelta: 105, moisturePercent: 7.4, farmerDisplayName: 'Rewari Tilhan Sahakari Samiti' },
        ],
      },
      {
        slug: 'pusa-bold-yellow',
        name: 'Pusa Bold Yellow',
        translations: { en: 'Pusa Bold Yellow', hi: 'पूसा बोल्ड पीली सरसों' },
        unitConversions: { KG: 1, BAG: 50, QUINTAL: 100 },
        description:
          'Bold golden-yellow mustard seeds prized for cold-pressed oil extraction and pickle/spice mills.',
        descriptionHi:
          'अचार, मसाला और कोल्ड-प्रेस्ड तेल के लिए मोटे दाने वाली पीली सरसों।',
        originRegion: 'Mahendragarh & Hisar',
        packagingSpec: '50 kg PP Bag',
        curingLabel: 'Machine Cleaned',
        customSpecs: [
          { label: 'Oil Content', value: '40%+', icon: 'nutrition' },
          { label: 'Moisture', value: '≤ 8%', icon: 'moisture' },
          { label: 'Foreign Matter', value: '≤ 1%', icon: 'purity' },
          { label: 'Shelf Life', value: '180 Days', icon: 'shelf_life' },
        ],
        gradeSpecs: [
          {
            code: 'GRADE_A',
            label: 'Grade A (Premium)',
            labelHi: 'ग्रेड A (प्रीमियम)',
            maxMoisturePercent: 8,
            maxForeignMatterPercent: 1,
            notes: 'Bright yellow bold kernels, pungent natural oil profile',
          },
        ],
        rates: [
          { gradeCode: 'GRADE_A', farmerBuyRate: 6100, consumerSellRate: 6760, trend: 'STABLE', apmcDelta: 70, moisturePercent: 7.6, farmerDisplayName: 'Hisar Oilseed Collective' },
        ],
      },
    ],
  },
];

// Hub-specific overrides (±₹50–₹150 / Quintal) on flagship varieties across 3 central Gurugram hubs
const HUB_RATE_OVERRIDES = {
  'KTC-GUR-SOHNA': {
    '1121-basmati-rice:GRADE_A': { buyDelta: 100, sellDelta: 150, trend: 'UP', apmcDelta: 180 },
    'sharbati-lokwan:GRADE_A': { buyDelta: 80, sellDelta: 110, trend: 'UP', apmcDelta: 110 },
    'nashik-red-onion-45-55mm:GRADE_A': { buyDelta: 70, sellDelta: 90, trend: 'UP', apmcDelta: 130 },
    'himsona-hybrid:GRADE_A': { buyDelta: 90, sellDelta: 120, trend: 'UP', apmcDelta: 150 },
    'black-bold-mustard:GRADE_A': { buyDelta: 60, sellDelta: 80, trend: 'UP', apmcDelta: 125 },
  },
  'KTC-GUR-DLF': {
    '1121-basmati-rice:GRADE_A': { buyDelta: 150, sellDelta: 150, trend: 'UP', apmcDelta: 210 },
    'sharbati-lokwan:GRADE_A': { buyDelta: 110, sellDelta: 130, trend: 'UP', apmcDelta: 125 },
    'nashik-red-onion-45-55mm:GRADE_A': { buyDelta: 100, sellDelta: 120, trend: 'UP', apmcDelta: 145 },
    'himsona-hybrid:GRADE_A': { buyDelta: 120, sellDelta: 140, trend: 'UP', apmcDelta: 165 },
    'black-bold-mustard:GRADE_A': { buyDelta: -50, sellDelta: -60, trend: 'STABLE', apmcDelta: 85 },
  },
  'KTC-GUR-MANESAR': {
    '1121-basmati-rice:GRADE_A': { buyDelta: -80, sellDelta: -100, trend: 'STABLE', apmcDelta: 95 },
    'sharbati-lokwan:GRADE_A': { buyDelta: -60, sellDelta: -80, trend: 'STABLE', apmcDelta: 65 },
    'nashik-red-onion-45-55mm:GRADE_A': { buyDelta: -70, sellDelta: -90, trend: 'DOWN', apmcDelta: 45 },
    'himsona-hybrid:GRADE_A': { buyDelta: -60, sellDelta: -80, trend: 'STABLE', apmcDelta: 80 },
    'black-bold-mustard:GRADE_A': { buyDelta: 100, sellDelta: 120, trend: 'UP', apmcDelta: 145 },
  },
};

async function upsertHub(hubDef) {
  const hub = await prisma.ktsHub.upsert({
    where: { code: hubDef.code },
    update: {
      name: hubDef.name,
      translations: hubDef.translations,
      addressLine: hubDef.addressLine,
      cityOrTown: hubDef.cityOrTown,
      district: hubDef.district,
      state: hubDef.state,
      pinCode: hubDef.pinCode,
      contactPhone: hubDef.contactPhone,
      operatingHours: hubDef.operatingHours,
      isActive: true,
      onboardingStatus: 'VERIFIED',
      latitude: hubDef.latitude,
      longitude: hubDef.longitude,
      metadata: hubDef.metadata,
    },
    create: {
      code: hubDef.code,
      name: hubDef.name,
      translations: hubDef.translations,
      addressLine: hubDef.addressLine,
      cityOrTown: hubDef.cityOrTown,
      district: hubDef.district,
      state: hubDef.state,
      pinCode: hubDef.pinCode,
      contactPhone: hubDef.contactPhone,
      operatingHours: hubDef.operatingHours,
      isActive: true,
      onboardingStatus: 'VERIFIED',
      latitude: hubDef.latitude,
      longitude: hubDef.longitude,
      metadata: hubDef.metadata,
    },
  });

  await prisma.$executeRaw`
    UPDATE "KtsHub"
    SET location = ST_SetSRID(ST_MakePoint(${hubDef.longitude}, ${hubDef.latitude}), 4326)::geography
    WHERE id = ${hub.id}
  `;

  const existingSafe = await prisma.cashAccount.findFirst({
    where: { hubId: hub.id, type: 'HUB_SAFE' },
    select: { id: true },
  });
  if (!existingSafe) {
    await prisma.cashAccount.create({
      data: {
        type: 'HUB_SAFE',
        hubId: hub.id,
        balance: 0,
        currency: 'INR',
        isActive: true,
      },
    });
  }

  return hub;
}

async function upsertCategory(catDef) {
  const existing = await prisma.category.findFirst({
    where: { slug: { in: catDef.slugAliases } },
  });

  if (existing) {
    return prisma.category.update({
      where: { id: existing.id },
      data: {
        name: existing.slug === catDef.slug ? catDef.name : existing.name,
        translations: existing.translations && Object.keys(existing.translations).length > 0
          ? existing.translations
          : catDef.translations,
        icon: existing.icon || catDef.icon,
        displayOrder: existing.displayOrder || catDef.displayOrder,
        isActive: true,
      },
    });
  }

  return prisma.category.create({
    data: {
      slug: catDef.slug,
      name: catDef.name,
      translations: catDef.translations,
      icon: catDef.icon,
      displayOrder: catDef.displayOrder,
      isActive: true,
    },
  });
}

async function upsertMandiRate({
  hubId,
  cropVarietyId,
  gradeCode,
  rateDate,
  farmerBuyRate,
  consumerSellRate,
  trend,
  apmcDelta,
}) {
  const marginPct =
    farmerBuyRate > 0
      ? round2(((consumerSellRate - farmerBuyRate) / farmerBuyRate) * 100)
      : 0;
  const minRate = Math.round(farmerBuyRate * 0.94);
  const maxRate = Math.round(farmerBuyRate * 1.06);

  const existing = await prisma.mandiRate.findFirst({
    where: {
      hubId: hubId ?? null,
      cropVarietyId,
      gradeCode,
      rateDate,
    },
    select: { id: true },
  });

  const payload = {
    hubId: hubId ?? null,
    cropVarietyId,
    grade: toQualityGradeEnum(gradeCode),
    gradeCode,
    rateDate,
    minRatePerUnit: minRate,
    maxRatePerUnit: maxRate,
    baseRatePerUnit: farmerBuyRate,
    farmerBuyRate,
    consumerSellRate,
    marginPercent: marginPct,
    unit: 'QUINTAL',
    trend,
    apmcDelta,
    status: 'PUBLISHED',
    isProcurementActive: true,
    publishedAt: new Date(),
  };

  if (existing) {
    return prisma.mandiRate.update({
      where: { id: existing.id },
      data: payload,
    });
  }

  return prisma.mandiRate.create({ data: payload });
}

async function seedDemoGurugram() {
  const rateDate = getTodayUtcDate();
  const counts = {
    hubs: 0,
    categories: 0,
    crops: 0,
    varieties: 0,
    globalRates: 0,
    hubOverrideRates: 0,
    inventories: 0,
    harvestLots: 0,
  };

  const hubMap = new Map();
  for (const hubDef of HUBS) {
    const hub = await upsertHub(hubDef);
    hubMap.set(hubDef.code, { hub, def: hubDef });
    counts.hubs += 1;
  }

  const categoryMap = new Map();
  for (const catDef of CATEGORIES) {
    const cat = await upsertCategory(catDef);
    categoryMap.set(catDef.key, cat);
    counts.categories += 1;
  }

  const deliveryHubEntries = Array.from(hubMap.values()).filter(
    (entry) => entry.def.inDeliveryRadius
  );

  let lotSeedIdx = 0;

  for (const cropDef of CROPS_AND_VARIETIES) {
    const category = categoryMap.get(cropDef.categoryKey);
    const existingCrop = await prisma.crop.findUnique({
      where: { slug: cropDef.slug },
    });

    const crop = existingCrop
      ? await prisma.crop.update({
          where: { id: existingCrop.id },
          data: {
            categoryId: category.id,
            name: cropDef.name,
            translations: cropDef.translations,
            botanicalName: cropDef.botanicalName,
            perishabilityType: cropDef.perishabilityType,
            shelfLifeDays: cropDef.shelfLifeDays,
            baseUnit: cropDef.baseUnit,
            unitConversions: cropDef.unitConversions,
            standardMoistureThreshold: cropDef.standardMoistureThreshold,
            isActive: true,
          },
        })
      : await prisma.crop.create({
          data: {
            categoryId: category.id,
            slug: cropDef.slug,
            name: cropDef.name,
            translations: cropDef.translations,
            botanicalName: cropDef.botanicalName,
            perishabilityType: cropDef.perishabilityType,
            shelfLifeDays: cropDef.shelfLifeDays,
            baseUnit: cropDef.baseUnit,
            unitConversions: cropDef.unitConversions,
            standardMoistureThreshold: cropDef.standardMoistureThreshold,
            isActive: true,
          },
        });
    counts.crops += 1;

    for (const varDef of cropDef.varieties) {
      const existingVar = await prisma.cropVariety.findUnique({
        where: { slug: varDef.slug },
      });

      const mergedMeta = {
        ...(existingVar?.metadata && typeof existingVar.metadata === 'object'
          ? existingVar.metadata
          : {}),
        customSpecs: varDef.customSpecs,
      };

      const variety = existingVar
        ? await prisma.cropVariety.update({
            where: { id: existingVar.id },
            data: {
              cropId: crop.id,
              name: varDef.name,
              translations: varDef.translations,
              unitConversions: varDef.unitConversions,
              gradeSpecs: varDef.gradeSpecs,
              description: varDef.description,
              descriptionHi: varDef.descriptionHi,
              originRegion: varDef.originRegion,
              packagingSpec: varDef.packagingSpec,
              curingLabel: varDef.curingLabel,
              isActive: true,
              metadata: mergedMeta,
            },
          })
        : await prisma.cropVariety.create({
            data: {
              cropId: crop.id,
              slug: varDef.slug,
              name: varDef.name,
              translations: varDef.translations,
              unitConversions: varDef.unitConversions,
              gradeSpecs: varDef.gradeSpecs,
              description: varDef.description,
              descriptionHi: varDef.descriptionHi,
              originRegion: varDef.originRegion,
              packagingSpec: varDef.packagingSpec,
              curingLabel: varDef.curingLabel,
              isActive: true,
              metadata: mergedMeta,
            },
          });
      counts.varieties += 1;

      for (const rateDef of varDef.rates) {
        await upsertMandiRate({
          hubId: null,
          cropVarietyId: variety.id,
          gradeCode: rateDef.gradeCode,
          rateDate,
          farmerBuyRate: rateDef.farmerBuyRate,
          consumerSellRate: rateDef.consumerSellRate,
          trend: rateDef.trend,
          apmcDelta: rateDef.apmcDelta,
        });
        counts.globalRates += 1;

        for (const [hubIdx, { hub, def: hubDef }] of deliveryHubEntries.entries()) {
          const overrideKey = `${varDef.slug}:${rateDef.gradeCode}`;
          const hubOverride = HUB_RATE_OVERRIDES[hubDef.code]?.[overrideKey];

          let effectiveSellPerQtl = rateDef.consumerSellRate;
          if (hubOverride) {
            const overrideBuy = rateDef.farmerBuyRate + hubOverride.buyDelta;
            const overrideSell = rateDef.consumerSellRate + hubOverride.sellDelta;
            await upsertMandiRate({
              hubId: hub.id,
              cropVarietyId: variety.id,
              gradeCode: rateDef.gradeCode,
              rateDate,
              farmerBuyRate: overrideBuy,
              consumerSellRate: overrideSell,
              trend: hubOverride.trend,
              apmcDelta: hubOverride.apmcDelta,
            });
            counts.hubOverrideRates += 1;
            effectiveSellPerQtl = overrideSell;
          }

          const pricePerKg = round2(effectiveSellPerQtl / 100);
          const strikePricePerKg = round2(pricePerKg * 1.09);
          const qualityGradeEnum = toQualityGradeEnum(rateDef.gradeCode);
          const qtyKg = 850 + ((lotSeedIdx * 375 + hubIdx * 620) % 6900);

          await prisma.hubInventory.upsert({
            where: {
              hubId_cropVarietyId_grade: {
                hubId: hub.id,
                cropVarietyId: variety.id,
                grade: qualityGradeEnum,
              },
            },
            update: {
              unit: 'KG',
              availableQty: qtyKg,
              baseSellingPricePerUnit: pricePerKg,
            },
            create: {
              hubId: hub.id,
              cropVarietyId: variety.id,
              grade: qualityGradeEnum,
              unit: 'KG',
              availableQty: qtyKg,
              reservedQty: 0,
              baseSellingPricePerUnit: pricePerKg,
            },
          });
          counts.inventories += 1;

          const shortHub = hubDef.code.replace('KTC-GUR-', '');
          const shortVar = varDef.slug
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '')
            .slice(0, 10);
          const shortGrade = rateDef.gradeCode.replace(/[^A-Z0-9]+/g, '').slice(0, 8);
          const lotCode = `DEMO-${shortHub}-${shortVar}-${shortGrade}`;
          const hoursAgo = 6 + ((lotSeedIdx * 5 + hubIdx * 7) % 30);
          const harvestedAt = new Date(Date.now() - hoursAgo * 3600 * 1000);

          await prisma.harvestLot.upsert({
            where: { lotCode },
            update: {
              cropVarietyId: variety.id,
              hubId: hub.id,
              farmerDisplayName: rateDef.farmerDisplayName,
              gradeCode: rateDef.gradeCode,
              unit: 'KG',
              availableQty: qtyKg,
              pricePerUnit: pricePerKg,
              strikePricePerUnit: strikePricePerKg,
              moisturePercent: rateDef.moisturePercent,
              harvestedAt,
              isVerifiedLot: true,
              approvalStatus: 'APPROVED',
              approvedAt: harvestedAt,
            },
            create: {
              lotCode,
              cropVarietyId: variety.id,
              hubId: hub.id,
              farmerDisplayName: rateDef.farmerDisplayName,
              gradeCode: rateDef.gradeCode,
              unit: 'KG',
              availableQty: qtyKg,
              reservedQty: 0,
              pricePerUnit: pricePerKg,
              strikePricePerUnit: strikePricePerKg,
              moisturePercent: rateDef.moisturePercent,
              harvestedAt,
              isVerifiedLot: true,
              approvalStatus: 'APPROVED',
              approvedAt: harvestedAt,
            },
          });
          counts.harvestLots += 1;
          lotSeedIdx += 1;
        }
      }
    }
  }

  console.log('Gurugram Demo Seed Summary:', JSON.stringify(counts, null, 2));
}

seedDemoGurugram()
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
