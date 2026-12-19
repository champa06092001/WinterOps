import type {
  CurrentWeatherData,
  DistrictRecord,
  HourlyForecastItem,
  ShelterEntity,
} from '../db/repository.js';
import type { SeverityLevel } from '../schemas/winterops.js';

export interface CatalogDistrictInput {
  districtId: string;
  name: string;
  lat: number;
  lng: number;
  population: number;
  vulnerablePopulation: number;
  normalMinTempC: number;
}

export interface IndiaStateCatalogEntry {
  stateId: string;
  name: string;
  kind: 'state' | 'ut';
  region:
    | 'Himalayan'
    | 'North'
    | 'East'
    | 'Northeast'
    | 'West'
    | 'Central'
    | 'South'
    | 'Islands';
  capital: string;
  center: { lat: number; lng: number };
  defaultZoom: number;
  depotName: string;
  depotDistrictId: string;
  districts: CatalogDistrictInput[];
}

export const INDIA_STATES_CATALOG: IndiaStateCatalogEntry[] = [
  {
    stateId: 'andhra-pradesh',
    name: 'Andhra Pradesh',
    kind: 'state',
    region: 'South',
    capital: 'Amaravati',
    center: { lat: 15.91, lng: 79.74 },
    defaultZoom: 7,
    depotName: 'Vijayawada State Relief Depot',
    depotDistrictId: 'vijayawada-ap',
    districts: [
      { districtId: 'araku-ap', name: 'Alluri Sitharama Raju (Araku)', lat: 18.3273, lng: 82.8775, population: 954000, vulnerablePopulation: 48000, normalMinTempC: 10.5 },
      { districtId: 'visakhapatnam-ap', name: 'Visakhapatnam', lat: 17.6868, lng: 83.2185, population: 2035000, vulnerablePopulation: 52000, normalMinTempC: 17.5 },
      { districtId: 'vijayawada-ap', name: 'NTR (Vijayawada)', lat: 16.5062, lng: 80.648, population: 1740000, vulnerablePopulation: 41000, normalMinTempC: 18.2 },
      { districtId: 'tirupati-ap', name: 'Tirupati', lat: 13.6288, lng: 79.4192, population: 1280000, vulnerablePopulation: 34000, normalMinTempC: 17.8 },
    ],
  },
  {
    stateId: 'arunachal-pradesh',
    name: 'Arunachal Pradesh',
    kind: 'state',
    region: 'Northeast',
    capital: 'Itanagar',
    center: { lat: 28.1, lng: 94.7 },
    defaultZoom: 7,
    depotName: 'Itanagar High-Altitude Supply Depot',
    depotDistrictId: 'itanagar-ar',
    districts: [
      { districtId: 'tawang-ar', name: 'Tawang', lat: 27.5861, lng: 91.8594, population: 55000, vulnerablePopulation: 16500, normalMinTempC: -1.5 },
      { districtId: 'bomdila-ar', name: 'West Kameng (Bomdila)', lat: 27.2646, lng: 92.4159, population: 89000, vulnerablePopulation: 21000, normalMinTempC: 2.2 },
      { districtId: 'ziro-ar', name: 'Lower Subansiri (Ziro)', lat: 27.5449, lng: 93.8197, population: 92000, vulnerablePopulation: 19000, normalMinTempC: 3.4 },
      { districtId: 'itanagar-ar', name: 'Papum Pare (Itanagar)', lat: 27.0844, lng: 93.6053, population: 198000, vulnerablePopulation: 28000, normalMinTempC: 9.8 },
    ],
  },
  {
    stateId: 'assam',
    name: 'Assam',
    kind: 'state',
    region: 'Northeast',
    capital: 'Dispur',
    center: { lat: 26.2, lng: 92.93 },
    defaultZoom: 7,
    depotName: 'Guwahati Brahmaputra Relief Hub',
    depotDistrictId: 'guwahati-as',
    districts: [
      { districtId: 'guwahati-as', name: 'Kamrup Metro (Guwahati)', lat: 26.1445, lng: 91.7362, population: 1380000, vulnerablePopulation: 54000, normalMinTempC: 10.6 },
      { districtId: 'dibrugarh-as', name: 'Dibrugarh', lat: 27.4728, lng: 94.912, population: 1450000, vulnerablePopulation: 48000, normalMinTempC: 9.4 },
      { districtId: 'jorhat-as', name: 'Jorhat', lat: 26.7509, lng: 94.2037, population: 1180000, vulnerablePopulation: 39000, normalMinTempC: 9.8 },
      { districtId: 'silchar-as', name: 'Cachar (Silchar)', lat: 24.8333, lng: 92.7789, population: 1890000, vulnerablePopulation: 52000, normalMinTempC: 11.4 },
    ],
  },
  {
    stateId: 'bihar',
    name: 'Bihar',
    kind: 'state',
    region: 'East',
    capital: 'Patna',
    center: { lat: 25.6, lng: 85.8 },
    defaultZoom: 7,
    depotName: 'Patna Gangetic Plains Relief Depot',
    depotDistrictId: 'patna-br',
    districts: [
      { districtId: 'patna-br', name: 'Patna', lat: 25.5941, lng: 85.1376, population: 6250000, vulnerablePopulation: 185000, normalMinTempC: 8.8 },
      { districtId: 'gaya-br', name: 'Gaya', lat: 24.7914, lng: 85.0002, population: 4720000, vulnerablePopulation: 142000, normalMinTempC: 7.4 },
      { districtId: 'muzaffarpur-br', name: 'Muzaffarpur', lat: 26.1209, lng: 85.3647, population: 5150000, vulnerablePopulation: 158000, normalMinTempC: 7.9 },
      { districtId: 'darbhanga-br', name: 'Darbhanga', lat: 26.1542, lng: 85.8918, population: 4210000, vulnerablePopulation: 132000, normalMinTempC: 8.1 },
      { districtId: 'bhagalpur-br', name: 'Bhagalpur', lat: 25.2425, lng: 86.9842, population: 3260000, vulnerablePopulation: 96000, normalMinTempC: 8.9 },
    ],
  },
  {
    stateId: 'chhattisgarh',
    name: 'Chhattisgarh',
    kind: 'state',
    region: 'Central',
    capital: 'Raipur',
    center: { lat: 21.27, lng: 81.86 },
    defaultZoom: 7,
    depotName: 'Raipur Central Relief Depot',
    depotDistrictId: 'raipur-cg',
    districts: [
      { districtId: 'ambikapur-cg', name: 'Surguja (Ambikapur)', lat: 23.1186, lng: 83.1954, population: 920000, vulnerablePopulation: 44000, normalMinTempC: 7.2 },
      { districtId: 'pendra-cg', name: 'Gaurela-Pendra-Marwahi', lat: 22.766, lng: 81.954, population: 380000, vulnerablePopulation: 26000, normalMinTempC: 8.0 },
      { districtId: 'raipur-cg', name: 'Raipur', lat: 21.2514, lng: 81.6296, population: 2450000, vulnerablePopulation: 62000, normalMinTempC: 12.1 },
      { districtId: 'bilaspur-cg', name: 'Bilaspur', lat: 22.0797, lng: 82.1409, population: 1960000, vulnerablePopulation: 51000, normalMinTempC: 11.2 },
    ],
  },
  {
    stateId: 'goa',
    name: 'Goa',
    kind: 'state',
    region: 'West',
    capital: 'Panaji',
    center: { lat: 15.49, lng: 73.82 },
    defaultZoom: 9,
    depotName: 'Panaji Coastal Emergency Depot',
    depotDistrictId: 'north-goa-ga',
    districts: [
      { districtId: 'north-goa-ga', name: 'North Goa (Panaji)', lat: 15.4909, lng: 73.8278, population: 880000, vulnerablePopulation: 16000, normalMinTempC: 19.8 },
      { districtId: 'south-goa-ga', name: 'South Goa (Margao)', lat: 15.2832, lng: 73.9862, population: 690000, vulnerablePopulation: 14000, normalMinTempC: 20.1 },
    ],
  },
  {
    stateId: 'gujarat',
    name: 'Gujarat',
    kind: 'state',
    region: 'West',
    capital: 'Gandhinagar',
    center: { lat: 22.6, lng: 71.5 },
    defaultZoom: 7,
    depotName: 'Ahmedabad State Relief Depot',
    depotDistrictId: 'ahmedabad-gj',
    districts: [
      { districtId: 'kutch-gj', name: 'Kutch (Bhuj / Naliya)', lat: 23.242, lng: 69.6669, population: 2250000, vulnerablePopulation: 68000, normalMinTempC: 8.5 },
      { districtId: 'banaskantha-gj', name: 'Banaskantha (Palanpur)', lat: 24.1724, lng: 72.4346, population: 3340000, vulnerablePopulation: 86000, normalMinTempC: 9.2 },
      { districtId: 'ahmedabad-gj', name: 'Ahmedabad', lat: 23.0225, lng: 72.5714, population: 7850000, vulnerablePopulation: 145000, normalMinTempC: 12.4 },
      { districtId: 'rajkot-gj', name: 'Rajkot', lat: 22.3039, lng: 70.8022, population: 4120000, vulnerablePopulation: 79000, normalMinTempC: 11.8 },
    ],
  },
  {
    stateId: 'haryana',
    name: 'Haryana',
    kind: 'state',
    region: 'North',
    capital: 'Chandigarh',
    center: { lat: 29.05, lng: 76.08 },
    defaultZoom: 7,
    depotName: 'Karnal GT Road Logistics Hub',
    depotDistrictId: 'karnal-hr',
    districts: [
      { districtId: 'hisar-hr', name: 'Hisar', lat: 29.1492, lng: 75.7217, population: 1890000, vulnerablePopulation: 72000, normalMinTempC: 5.2 },
      { districtId: 'narnaul-hr', name: 'Mahendragarh (Narnaul)', lat: 28.0444, lng: 76.1083, population: 985000, vulnerablePopulation: 43000, normalMinTempC: 4.8 },
      { districtId: 'karnal-hr', name: 'Karnal', lat: 29.6857, lng: 76.9905, population: 1620000, vulnerablePopulation: 58000, normalMinTempC: 6.1 },
      { districtId: 'gurugram-hr', name: 'Gurugram', lat: 28.4595, lng: 77.0266, population: 1750000, vulnerablePopulation: 64000, normalMinTempC: 6.9 },
    ],
  },
  {
    stateId: 'himachal-pradesh',
    name: 'Himachal Pradesh',
    kind: 'state',
    region: 'Himalayan',
    capital: 'Shimla',
    center: { lat: 31.8, lng: 77.2 },
    defaultZoom: 7,
    depotName: 'Shimla Himalayan Relief Depot',
    depotDistrictId: 'shimla-hp',
    districts: [
      { districtId: 'keylong-hp', name: 'Lahaul and Spiti (Keylong)', lat: 32.571, lng: 77.032, population: 34000, vulnerablePopulation: 14200, normalMinTempC: -8.5 },
      { districtId: 'kullu-hp', name: 'Kullu (Manali)', lat: 31.9592, lng: 77.1089, population: 465000, vulnerablePopulation: 38000, normalMinTempC: 0.8 },
      { districtId: 'shimla-hp', name: 'Shimla', lat: 31.1048, lng: 77.1734, population: 855000, vulnerablePopulation: 49000, normalMinTempC: 2.1 },
      { districtId: 'kinnaur-hp', name: 'Kinnaur (Reckong Peo)', lat: 31.5416, lng: 78.2755, population: 89000, vulnerablePopulation: 21000, normalMinTempC: -2.4 },
      { districtId: 'kangra-hp', name: 'Kangra (Dharamshala)', lat: 32.219, lng: 76.3234, population: 1610000, vulnerablePopulation: 54000, normalMinTempC: 5.4 },
    ],
  },
  {
    stateId: 'jharkhand',
    name: 'Jharkhand',
    kind: 'state',
    region: 'East',
    capital: 'Ranchi',
    center: { lat: 23.61, lng: 85.27 },
    defaultZoom: 7,
    depotName: 'Ranchi Chota Nagpur Relief Depot',
    depotDistrictId: 'ranchi-jh',
    districts: [
      { districtId: 'ranchi-jh', name: 'Ranchi', lat: 23.3441, lng: 85.3096, population: 3120000, vulnerablePopulation: 94000, normalMinTempC: 7.8 },
      { districtId: 'daltonganj-jh', name: 'Palamu (Daltonganj)', lat: 24.0365, lng: 84.069, population: 2050000, vulnerablePopulation: 78000, normalMinTempC: 6.9 },
      { districtId: 'hazaribagh-jh', name: 'Hazaribagh', lat: 23.9925, lng: 85.3637, population: 1840000, vulnerablePopulation: 65000, normalMinTempC: 7.2 },
      { districtId: 'dhanbad-jh', name: 'Dhanbad', lat: 23.7957, lng: 86.4304, population: 2850000, vulnerablePopulation: 74000, normalMinTempC: 9.1 },
    ],
  },
  {
    stateId: 'karnataka',
    name: 'Karnataka',
    kind: 'state',
    region: 'South',
    capital: 'Bengaluru',
    center: { lat: 14.8, lng: 76.1 },
    defaultZoom: 7,
    depotName: 'Bengaluru State Logistics Depot',
    depotDistrictId: 'bengaluru-ka',
    districts: [
      { districtId: 'bidar-ka', name: 'Bidar', lat: 17.9104, lng: 77.5199, population: 1820000, vulnerablePopulation: 48000, normalMinTempC: 11.4 },
      { districtId: 'belagavi-ka', name: 'Belagavi', lat: 15.8497, lng: 74.4977, population: 5050000, vulnerablePopulation: 76000, normalMinTempC: 13.2 },
      { districtId: 'kodagu-ka', name: 'Kodagu (Madikeri)', lat: 12.4244, lng: 75.7382, population: 585000, vulnerablePopulation: 24000, normalMinTempC: 12.6 },
      { districtId: 'bengaluru-ka', name: 'Bengaluru Urban', lat: 12.9716, lng: 77.5946, population: 12300000, vulnerablePopulation: 135000, normalMinTempC: 15.1 },
    ],
  },
  {
    stateId: 'kerala',
    name: 'Kerala',
    kind: 'state',
    region: 'South',
    capital: 'Thiruvananthapuram',
    center: { lat: 10.35, lng: 76.4 },
    defaultZoom: 7,
    depotName: 'Ernakulam State Relief Depot',
    depotDistrictId: 'ernakulam-kl',
    districts: [
      { districtId: 'idukki-kl', name: 'Idukki (Munnar)', lat: 10.0889, lng: 77.0595, population: 1120000, vulnerablePopulation: 38000, normalMinTempC: 10.2 },
      { districtId: 'wayanad-kl', name: 'Wayanad', lat: 11.6854, lng: 76.132, population: 845000, vulnerablePopulation: 29000, normalMinTempC: 13.4 },
      { districtId: 'ernakulam-kl', name: 'Ernakulam', lat: 9.9816, lng: 76.2999, population: 3420000, vulnerablePopulation: 44000, normalMinTempC: 22.1 },
      { districtId: 'thiruvananthapuram-kl', name: 'Thiruvananthapuram', lat: 8.5241, lng: 76.9366, population: 3400000, vulnerablePopulation: 41000, normalMinTempC: 22.5 },
    ],
  },
  {
    stateId: 'madhya-pradesh',
    name: 'Madhya Pradesh',
    kind: 'state',
    region: 'Central',
    capital: 'Bhopal',
    center: { lat: 23.47, lng: 77.94 },
    defaultZoom: 7,
    depotName: 'Bhopal Central Relief Depot',
    depotDistrictId: 'bhopal-mp',
    districts: [
      { districtId: 'gwalior-mp', name: 'Gwalior', lat: 26.2183, lng: 78.1828, population: 2180000, vulnerablePopulation: 82000, normalMinTempC: 6.4 },
      { districtId: 'nowgong-mp', name: 'Chhatarpur (Nowgong)', lat: 25.0607, lng: 79.4422, population: 1890000, vulnerablePopulation: 74000, normalMinTempC: 5.9 },
      { districtId: 'bhopal-mp', name: 'Bhopal', lat: 23.2599, lng: 77.4126, population: 2620000, vulnerablePopulation: 79000, normalMinTempC: 9.4 },
      { districtId: 'indore-mp', name: 'Indore', lat: 22.7196, lng: 75.8577, population: 3580000, vulnerablePopulation: 85000, normalMinTempC: 9.8 },
      { districtId: 'jabalpur-mp', name: 'Jabalpur', lat: 23.1815, lng: 79.9864, population: 2640000, vulnerablePopulation: 72000, normalMinTempC: 8.6 },
    ],
  },
  {
    stateId: 'maharashtra',
    name: 'Maharashtra',
    kind: 'state',
    region: 'West',
    capital: 'Mumbai',
    center: { lat: 19.6, lng: 75.8 },
    defaultZoom: 7,
    depotName: 'Pune Sahyadri Relief Depot',
    depotDistrictId: 'pune-mh',
    districts: [
      { districtId: 'nashik-mh', name: 'Nashik (Niphad)', lat: 19.9975, lng: 73.7898, population: 6450000, vulnerablePopulation: 112000, normalMinTempC: 9.5 },
      { districtId: 'nagpur-mh', name: 'Nagpur', lat: 21.1458, lng: 79.0882, population: 4950000, vulnerablePopulation: 98000, normalMinTempC: 11.2 },
      { districtId: 'pune-mh', name: 'Pune', lat: 18.5204, lng: 73.8567, population: 9900000, vulnerablePopulation: 125000, normalMinTempC: 11.8 },
      { districtId: 'aurangabad-mh', name: 'Chhatrapati Sambhajinagar', lat: 19.8762, lng: 75.3433, population: 3920000, vulnerablePopulation: 76000, normalMinTempC: 11.4 },
    ],
  },
  {
    stateId: 'manipur',
    name: 'Manipur',
    kind: 'state',
    region: 'Northeast',
    capital: 'Imphal',
    center: { lat: 24.75, lng: 93.9 },
    defaultZoom: 8,
    depotName: 'Imphal Valley Relief Depot',
    depotDistrictId: 'imphal-mn',
    districts: [
      { districtId: 'senapati-mn', name: 'Senapati', lat: 25.2704, lng: 94.0228, population: 495000, vulnerablePopulation: 24000, normalMinTempC: 4.5 },
      { districtId: 'ukhrul-mn', name: 'Ukhrul', lat: 25.0968, lng: 94.3617, population: 198000, vulnerablePopulation: 18000, normalMinTempC: 4.1 },
      { districtId: 'imphal-mn', name: 'Imphal West', lat: 24.817, lng: 93.9368, population: 545000, vulnerablePopulation: 26000, normalMinTempC: 6.8 },
    ],
  },
  {
    stateId: 'meghalaya',
    name: 'Meghalaya',
    kind: 'state',
    region: 'Northeast',
    capital: 'Shillong',
    center: { lat: 25.55, lng: 91.35 },
    defaultZoom: 8,
    depotName: 'Shillong Plateau Relief Depot',
    depotDistrictId: 'shillong-ml',
    districts: [
      { districtId: 'shillong-ml', name: 'East Khasi Hills (Shillong)', lat: 25.5788, lng: 91.8933, population: 880000, vulnerablePopulation: 39000, normalMinTempC: 4.8 },
      { districtId: 'jowai-ml', name: 'West Jaintia Hills (Jowai)', lat: 25.4461, lng: 92.2013, population: 295000, vulnerablePopulation: 18000, normalMinTempC: 5.2 },
      { districtId: 'tura-ml', name: 'West Garo Hills (Tura)', lat: 25.5141, lng: 90.2026, population: 685000, vulnerablePopulation: 26000, normalMinTempC: 10.4 },
    ],
  },
  {
    stateId: 'mizoram',
    name: 'Mizoram',
    kind: 'state',
    region: 'Northeast',
    capital: 'Aizawl',
    center: { lat: 23.45, lng: 92.85 },
    defaultZoom: 8,
    depotName: 'Aizawl Highland Relief Depot',
    depotDistrictId: 'aizawl-mz',
    districts: [
      { districtId: 'champhai-mz', name: 'Champhai', lat: 23.4566, lng: 93.3282, population: 135000, vulnerablePopulation: 14000, normalMinTempC: 5.4 },
      { districtId: 'aizawl-mz', name: 'Aizawl', lat: 23.7271, lng: 92.7176, population: 420000, vulnerablePopulation: 22000, normalMinTempC: 8.6 },
      { districtId: 'lunglei-mz', name: 'Lunglei', lat: 22.8856, lng: 92.7414, population: 172000, vulnerablePopulation: 12000, normalMinTempC: 9.2 },
    ],
  },
  {
    stateId: 'nagaland',
    name: 'Nagaland',
    kind: 'state',
    region: 'Northeast',
    capital: 'Kohima',
    center: { lat: 26.05, lng: 94.45 },
    defaultZoom: 8,
    depotName: 'Dimapur Regional Relief Hub',
    depotDistrictId: 'dimapur-nl',
    districts: [
      { districtId: 'kohima-nl', name: 'Kohima', lat: 25.6751, lng: 94.1086, population: 285000, vulnerablePopulation: 21000, normalMinTempC: 4.9 },
      { districtId: 'phek-nl', name: 'Phek (Zunheboto/Pfizer)', lat: 25.6626, lng: 94.4706, population: 172000, vulnerablePopulation: 16000, normalMinTempC: 4.3 },
      { districtId: 'dimapur-nl', name: 'Dimapur', lat: 25.9091, lng: 93.7266, population: 410000, vulnerablePopulation: 24000, normalMinTempC: 9.6 },
    ],
  },
  {
    stateId: 'odisha',
    name: 'Odisha',
    kind: 'state',
    region: 'East',
    capital: 'Bhubaneswar',
    center: { lat: 20.6, lng: 84.5 },
    defaultZoom: 7,
    depotName: 'Bhubaneswar State Relief Depot',
    depotDistrictId: 'khordha-od',
    districts: [
      { districtId: 'kandhamal-od', name: 'Kandhamal (Daringbadi)', lat: 19.9032, lng: 84.1292, population: 785000, vulnerablePopulation: 49000, normalMinTempC: 5.5 },
      { districtId: 'sundargarh-od', name: 'Sundargarh (Rourkela)', lat: 22.1167, lng: 84.0306, population: 2190000, vulnerablePopulation: 62000, normalMinTempC: 9.4 },
      { districtId: 'koraput-od', name: 'Koraput', lat: 18.8135, lng: 82.7123, population: 1450000, vulnerablePopulation: 54000, normalMinTempC: 9.1 },
      { districtId: 'khordha-od', name: 'Khordha (Bhubaneswar)', lat: 20.2961, lng: 85.8245, population: 2410000, vulnerablePopulation: 52000, normalMinTempC: 14.8 },
    ],
  },
  {
    stateId: 'punjab',
    name: 'Punjab',
    kind: 'state',
    region: 'North',
    capital: 'Chandigarh',
    center: { lat: 31.05, lng: 75.4 },
    defaultZoom: 7,
    depotName: 'Ludhiana Central Relief Depot',
    depotDistrictId: 'ludhiana-pb',
    districts: [
      { districtId: 'amritsar-pb', name: 'Amritsar', lat: 31.634, lng: 74.8723, population: 2680000, vulnerablePopulation: 94000, normalMinTempC: 4.1 },
      { districtId: 'bathinda-pb', name: 'Bathinda', lat: 30.211, lng: 74.9455, population: 1490000, vulnerablePopulation: 62000, normalMinTempC: 4.4 },
      { districtId: 'jalandhar-pb', name: 'Jalandhar', lat: 31.326, lng: 75.5762, population: 2350000, vulnerablePopulation: 76000, normalMinTempC: 5.2 },
      { districtId: 'ludhiana-pb', name: 'Ludhiana', lat: 30.901, lng: 75.8573, population: 3750000, vulnerablePopulation: 108000, normalMinTempC: 5.6 },
    ],
  },
  {
    stateId: 'rajasthan',
    name: 'Rajasthan',
    kind: 'state',
    region: 'West',
    capital: 'Jaipur',
    center: { lat: 26.8, lng: 73.7 },
    defaultZoom: 6,
    depotName: 'Jaipur Desert & Aravalli Relief Hub',
    depotDistrictId: 'jaipur-rj',
    districts: [
      { districtId: 'churu-rj', name: 'Churu', lat: 28.2925, lng: 74.9672, population: 2180000, vulnerablePopulation: 86000, normalMinTempC: 3.8 },
      { districtId: 'sikar-rj', name: 'Sikar (Fatehpur)', lat: 27.6094, lng: 75.1398, population: 2820000, vulnerablePopulation: 92000, normalMinTempC: 4.2 },
      { districtId: 'sirohi-rj', name: 'Sirohi (Mount Abu)', lat: 24.5926, lng: 72.7156, population: 1110000, vulnerablePopulation: 44000, normalMinTempC: 3.9 },
      { districtId: 'bikaner-rj', name: 'Bikaner', lat: 28.0229, lng: 73.3119, population: 2540000, vulnerablePopulation: 78000, normalMinTempC: 5.5 },
      { districtId: 'jaipur-rj', name: 'Jaipur', lat: 26.9124, lng: 75.7873, population: 7150000, vulnerablePopulation: 145000, normalMinTempC: 7.8 },
    ],
  },
  {
    stateId: 'sikkim',
    name: 'Sikkim',
    kind: 'state',
    region: 'Himalayan',
    capital: 'Gangtok',
    center: { lat: 27.53, lng: 88.51 },
    defaultZoom: 9,
    depotName: 'Gangtok Alpine Logistics Depot',
    depotDistrictId: 'gangtok-sk',
    districts: [
      { districtId: 'mangan-sk', name: 'Mangan (North Sikkim)', lat: 27.509, lng: 88.5326, population: 46000, vulnerablePopulation: 14000, normalMinTempC: 0.5 },
      { districtId: 'gangtok-sk', name: 'Gangtok', lat: 27.3389, lng: 88.6065, population: 295000, vulnerablePopulation: 24000, normalMinTempC: 4.2 },
      { districtId: 'gyalshing-sk', name: 'Gyalshing', lat: 27.2895, lng: 88.2546, population: 142000, vulnerablePopulation: 15000, normalMinTempC: 4.8 },
    ],
  },
  {
    stateId: 'tamil-nadu',
    name: 'Tamil Nadu',
    kind: 'state',
    region: 'South',
    capital: 'Chennai',
    center: { lat: 11.12, lng: 78.65 },
    defaultZoom: 7,
    depotName: 'Chennai State Relief Depot',
    depotDistrictId: 'chennai-tn',
    districts: [
      { districtId: 'nilgiris-tn', name: 'The Nilgiris (Ooty)', lat: 11.4102, lng: 76.695, population: 765000, vulnerablePopulation: 34000, normalMinTempC: 5.8 },
      { districtId: 'dindigul-tn', name: 'Dindigul (Kodaikanal)', lat: 10.2381, lng: 77.4892, population: 2210000, vulnerablePopulation: 48000, normalMinTempC: 9.2 },
      { districtId: 'coimbatore-tn', name: 'Coimbatore', lat: 11.0168, lng: 76.9558, population: 3650000, vulnerablePopulation: 56000, normalMinTempC: 18.2 },
      { districtId: 'chennai-tn', name: 'Chennai', lat: 13.0827, lng: 80.2707, population: 5200000, vulnerablePopulation: 82000, normalMinTempC: 20.4 },
    ],
  },
  {
    stateId: 'telangana',
    name: 'Telangana',
    kind: 'state',
    region: 'South',
    capital: 'Hyderabad',
    center: { lat: 17.85, lng: 79.15 },
    defaultZoom: 7,
    depotName: 'Hyderabad State Relief Depot',
    depotDistrictId: 'hyderabad-tg',
    districts: [
      { districtId: 'adilabad-tg', name: 'Adilabad', lat: 19.6641, lng: 78.532, population: 745000, vulnerablePopulation: 36000, normalMinTempC: 10.2 },
      { districtId: 'medak-tg', name: 'Medak', lat: 18.0453, lng: 78.2608, population: 790000, vulnerablePopulation: 28000, normalMinTempC: 11.9 },
      { districtId: 'hyderabad-tg', name: 'Hyderabad', lat: 17.385, lng: 78.4867, population: 4350000, vulnerablePopulation: 84000, normalMinTempC: 14.5 },
      { districtId: 'warangal-tg', name: 'Warangal', lat: 17.9689, lng: 79.5941, population: 1150000, vulnerablePopulation: 34000, normalMinTempC: 14.2 },
    ],
  },
  {
    stateId: 'tripura',
    name: 'Tripura',
    kind: 'state',
    region: 'Northeast',
    capital: 'Agartala',
    center: { lat: 23.85, lng: 91.75 },
    defaultZoom: 8,
    depotName: 'Agartala State Relief Depot',
    depotDistrictId: 'agartala-tr',
    districts: [
      { districtId: 'agartala-tr', name: 'West Tripura (Agartala)', lat: 23.8315, lng: 91.2868, population: 980000, vulnerablePopulation: 38000, normalMinTempC: 9.8 },
      { districtId: 'dhalai-tr', name: 'Dhalai (Ambassa)', lat: 23.922, lng: 91.855, population: 405000, vulnerablePopulation: 22000, normalMinTempC: 8.9 },
      { districtId: 'north-tripura-tr', name: 'North Tripura (Dharmanagar)', lat: 24.3746, lng: 92.167, population: 445000, vulnerablePopulation: 21000, normalMinTempC: 9.2 },
    ],
  },
  {
    stateId: 'uttar-pradesh',
    name: 'Uttar Pradesh',
    kind: 'state',
    region: 'North',
    capital: 'Lucknow',
    center: { lat: 26.85, lng: 80.5 },
    defaultZoom: 6,
    depotName: 'Lucknow Gangetic Logistics Hub',
    depotDistrictId: 'lucknow-up',
    districts: [
      { districtId: 'muzaffarnagar-up', name: 'Muzaffarnagar', lat: 29.4727, lng: 77.7085, population: 4420000, vulnerablePopulation: 148000, normalMinTempC: 5.2 },
      { districtId: 'agra-up', name: 'Agra', lat: 27.1767, lng: 78.0081, population: 4720000, vulnerablePopulation: 136000, normalMinTempC: 6.4 },
      { districtId: 'lucknow-up', name: 'Lucknow', lat: 26.8467, lng: 80.9462, population: 4950000, vulnerablePopulation: 162000, normalMinTempC: 7.1 },
      { districtId: 'kanpur-up', name: 'Kanpur Nagar', lat: 26.4499, lng: 80.3319, population: 4880000, vulnerablePopulation: 154000, normalMinTempC: 6.8 },
      { districtId: 'varanasi-up', name: 'Varanasi', lat: 25.3176, lng: 82.9739, population: 3920000, vulnerablePopulation: 128000, normalMinTempC: 7.9 },
      { districtId: 'gorakhpur-up', name: 'Gorakhpur', lat: 26.7606, lng: 83.3732, population: 4750000, vulnerablePopulation: 149000, normalMinTempC: 7.6 },
    ],
  },
  {
    stateId: 'uttarakhand',
    name: 'Uttarakhand',
    kind: 'state',
    region: 'Himalayan',
    capital: 'Dehradun',
    center: { lat: 30.15, lng: 79.1 },
    defaultZoom: 7,
    depotName: 'Dehradun Garhwal Relief Depot',
    depotDistrictId: 'dehradun-uk',
    districts: [
      { districtId: 'chamoli-uk', name: 'Chamoli (Joshimath)', lat: 30.5506, lng: 79.566, population: 412000, vulnerablePopulation: 34000, normalMinTempC: -1.8 },
      { districtId: 'uttarkashi-uk', name: 'Uttarkashi', lat: 30.7268, lng: 78.4354, population: 352000, vulnerablePopulation: 29000, normalMinTempC: 0.4 },
      { districtId: 'pithoragarh-uk', name: 'Pithoragarh (Munsiyari)', lat: 29.5829, lng: 80.2182, population: 512000, vulnerablePopulation: 36000, normalMinTempC: 1.5 },
      { districtId: 'nainital-uk', name: 'Nainital (Mukteshwar)', lat: 29.3919, lng: 79.4542, population: 1020000, vulnerablePopulation: 44000, normalMinTempC: 3.2 },
      { districtId: 'dehradun-uk', name: 'Dehradun', lat: 30.3165, lng: 78.0322, population: 1850000, vulnerablePopulation: 62000, normalMinTempC: 5.8 },
    ],
  },
  {
    stateId: 'west-bengal',
    name: 'West Bengal',
    kind: 'state',
    region: 'East',
    capital: 'Kolkata',
    center: { lat: 25.2, lng: 87.7 },
    defaultZoom: 7,
    depotName: 'Siliguri North Bengal Central Depot',
    depotDistrictId: 'siliguri',
    districts: [
      { districtId: 'darjeeling', name: 'Darjeeling', lat: 27.041, lng: 88.2663, population: 1846823, vulnerablePopulation: 42500, normalMinTempC: 6.2 },
      { districtId: 'kalimpong', name: 'Kalimpong', lat: 27.0594, lng: 88.4695, population: 251642, vulnerablePopulation: 18200, normalMinTempC: 7.4 },
      { districtId: 'purulia', name: 'Purulia', lat: 23.3322, lng: 86.3616, population: 2930115, vulnerablePopulation: 68400, normalMinTempC: 11.4 },
      { districtId: 'bardhaman', name: 'Bardhaman', lat: 23.2324, lng: 87.8615, population: 7717563, vulnerablePopulation: 91200, normalMinTempC: 12.1 },
      { districtId: 'siliguri', name: 'Siliguri', lat: 26.7271, lng: 88.3953, population: 1057438, vulnerablePopulation: 34800, normalMinTempC: 10.8 },
    ],
  },
  // Union Territories (8)
  {
    stateId: 'andaman-nicobar',
    name: 'Andaman and Nicobar Islands',
    kind: 'ut',
    region: 'Islands',
    capital: 'Sri Vijaya Puram',
    center: { lat: 11.62, lng: 92.72 },
    defaultZoom: 7,
    depotName: 'Port Blair Island Relief Depot',
    depotDistrictId: 'south-andaman-an',
    districts: [
      { districtId: 'south-andaman-an', name: 'South Andaman', lat: 11.6234, lng: 92.7265, population: 245000, vulnerablePopulation: 12000, normalMinTempC: 22.8 },
      { districtId: 'nicobar-an', name: 'Nicobar', lat: 9.157, lng: 92.819, population: 38000, vulnerablePopulation: 6500, normalMinTempC: 23.5 },
    ],
  },
  {
    stateId: 'chandigarh',
    name: 'Chandigarh',
    kind: 'ut',
    region: 'North',
    capital: 'Chandigarh',
    center: { lat: 30.7333, lng: 76.7794 },
    defaultZoom: 11,
    depotName: 'Chandigarh UT Central Relief Depot',
    depotDistrictId: 'chandigarh-ch',
    districts: [
      { districtId: 'chandigarh-ch', name: 'Chandigarh', lat: 30.7333, lng: 76.7794, population: 1180000, vulnerablePopulation: 44000, normalMinTempC: 5.5 },
    ],
  },
  {
    stateId: 'dadra-nagar-haveli-daman-diu',
    name: 'Dadra and Nagar Haveli and Daman and Diu',
    kind: 'ut',
    region: 'West',
    capital: 'Daman',
    center: { lat: 20.39, lng: 72.83 },
    defaultZoom: 9,
    depotName: 'Daman & Silvassa UT Relief Depot',
    depotDistrictId: 'daman-dd',
    districts: [
      { districtId: 'daman-dd', name: 'Daman', lat: 20.3974, lng: 72.8328, population: 215000, vulnerablePopulation: 11000, normalMinTempC: 15.8 },
      { districtId: 'silvassa-dd', name: 'Dadra and Nagar Haveli (Silvassa)', lat: 20.2737, lng: 73.0169, population: 375000, vulnerablePopulation: 18000, normalMinTempC: 14.2 },
    ],
  },
  {
    stateId: 'delhi',
    name: 'Delhi',
    kind: 'ut',
    region: 'North',
    capital: 'New Delhi',
    center: { lat: 28.6139, lng: 77.209 },
    defaultZoom: 10,
    depotName: 'Delhi DUSIB Central Relief Depot',
    depotDistrictId: 'central-delhi-dl',
    districts: [
      { districtId: 'central-delhi-dl', name: 'Central Delhi (Kashmere Gate)', lat: 28.667, lng: 77.228, population: 1420000, vulnerablePopulation: 95000, normalMinTempC: 6.4 },
      { districtId: 'new-delhi-dl', name: 'New Delhi (Lodhi Road)', lat: 28.5916, lng: 77.2273, population: 1180000, vulnerablePopulation: 48000, normalMinTempC: 6.1 },
      { districtId: 'north-delhi-dl', name: 'North Delhi (Narela)', lat: 28.853, lng: 77.092, population: 1650000, vulnerablePopulation: 72000, normalMinTempC: 5.5 },
      { districtId: 'east-delhi-dl', name: 'East Delhi (Anand Vihar)', lat: 28.6469, lng: 77.316, population: 1850000, vulnerablePopulation: 78000, normalMinTempC: 6.5 },
    ],
  },
  {
    stateId: 'jammu-kashmir',
    name: 'Jammu and Kashmir',
    kind: 'ut',
    region: 'Himalayan',
    capital: 'Srinagar / Jammu',
    center: { lat: 33.77, lng: 75.3 },
    defaultZoom: 7,
    depotName: 'Srinagar Winter Emergency Depot',
    depotDistrictId: 'srinagar-jk',
    districts: [
      { districtId: 'srinagar-jk', name: 'Srinagar', lat: 34.0837, lng: 74.7973, population: 1380000, vulnerablePopulation: 74000, normalMinTempC: -2.1 },
      { districtId: 'baramulla-jk', name: 'Baramulla (Gulmarg)', lat: 34.209, lng: 74.3429, population: 1080000, vulnerablePopulation: 62000, normalMinTempC: -3.5 },
      { districtId: 'anantnag-jk', name: 'Anantnag (Pahalgam)', lat: 33.7311, lng: 75.1487, population: 1150000, vulnerablePopulation: 58000, normalMinTempC: -2.8 },
      { districtId: 'jammu-jk', name: 'Jammu', lat: 32.7266, lng: 74.857, population: 1620000, vulnerablePopulation: 66000, normalMinTempC: 7.4 },
    ],
  },
  {
    stateId: 'ladakh',
    name: 'Ladakh',
    kind: 'ut',
    region: 'Himalayan',
    capital: 'Leh',
    center: { lat: 34.15, lng: 77.57 },
    defaultZoom: 7,
    depotName: 'Leh Trans-Himalayan Relief Depot',
    depotDistrictId: 'leh-la',
    districts: [
      { districtId: 'leh-la', name: 'Leh', lat: 34.1526, lng: 77.5771, population: 147000, vulnerablePopulation: 32000, normalMinTempC: -13.5 },
      { districtId: 'kargil-la', name: 'Kargil (Drass)', lat: 34.5539, lng: 76.1349, population: 152000, vulnerablePopulation: 38000, normalMinTempC: -16.0 },
    ],
  },
  {
    stateId: 'lakshadweep',
    name: 'Lakshadweep',
    kind: 'ut',
    region: 'Islands',
    capital: 'Kavaratti',
    center: { lat: 10.56, lng: 72.64 },
    defaultZoom: 8,
    depotName: 'Kavaratti Island Relief Depot',
    depotDistrictId: 'kavaratti-ld',
    districts: [
      { districtId: 'kavaratti-ld', name: 'Lakshadweep (Kavaratti)', lat: 10.5667, lng: 72.6417, population: 68000, vulnerablePopulation: 4500, normalMinTempC: 24.5 },
    ],
  },
  {
    stateId: 'puducherry',
    name: 'Puducherry',
    kind: 'ut',
    region: 'South',
    capital: 'Puducherry',
    center: { lat: 11.94, lng: 79.8 },
    defaultZoom: 10,
    depotName: 'Puducherry UT Relief Depot',
    depotDistrictId: 'puducherry-py',
    districts: [
      { districtId: 'puducherry-py', name: 'Puducherry', lat: 11.9416, lng: 79.8083, population: 995000, vulnerablePopulation: 24000, normalMinTempC: 20.8 },
      { districtId: 'karaikal-py', name: 'Karaikal', lat: 10.9254, lng: 79.838, population: 215000, vulnerablePopulation: 9000, normalMinTempC: 21.2 },
    ],
  },
];

export function findStateInCatalog(stateIdOrName: string): IndiaStateCatalogEntry | undefined {
  const normalized = stateIdOrName.trim().toLowerCase();
  return INDIA_STATES_CATALOG.find(
    (s) => s.stateId === normalized || s.name.toLowerCase() === normalized
  );
}

export function buildBaselineWeather(normalMinTempC: number): {
  currentWeather: CurrentWeatherData;
  hourlyForecast: HourlyForecastItem[];
  riskLevel: SeverityLevel;
} {
  const temp = Number((normalMinTempC + 0.5).toFixed(1));
  const vis = temp <= 4 ? 240 : 750;
  const riskLevel: SeverityLevel =
    temp <= 2 ? 'critical' : temp <= 4 ? 'high' : vis <= 200 ? 'medium' : 'low';

  const now = new Date().toISOString();
  const currentWeather: CurrentWeatherData = {
    temperatureC: temp,
    feelsLikeC: Number((temp - 2.2).toFixed(1)),
    windSpeedKmh: temp <= 4 ? 18 : 11,
    humidityPct: 76,
    visibilityMeters: vis,
    condition:
      temp <= 2
        ? 'Severe Cold Wave Baseline'
        : temp <= 4
          ? 'Cold Wave Advisory'
          : 'Seasonal Winter Conditions',
    updatedAt: now,
  };

  const hours = ['18:00', '21:00', '00:00', '03:00', '06:00', '09:00', '12:00', '15:00'];
  const offsets = [1.5, 0.4, -0.8, -1.6, -1.1, 1.8, 5.2, 4.0];
  const hourlyForecast: HourlyForecastItem[] = hours.map((time, idx) => ({
    time,
    temperatureC: Number((temp + offsets[idx]).toFixed(1)),
    visibilityMeters: idx >= 2 && idx <= 4 ? Math.max(140, vis - 180) : vis + 250,
    humidityPct: idx >= 2 && idx <= 4 ? 86 : 68,
  }));

  return { currentWeather, hourlyForecast, riskLevel };
}

export function buildStateSeedEntities(state: IndiaStateCatalogEntry): {
  districts: DistrictRecord[];
  shelters: ShelterEntity[];
} {
  const districts: DistrictRecord[] = state.districts.map((d) => {
    const baseline = buildBaselineWeather(d.normalMinTempC);
    return {
      districtId: d.districtId,
      name: d.name,
      state: state.name,
      coordinates: { lat: d.lat, lng: d.lng },
      population: d.population,
      vulnerablePopulation: d.vulnerablePopulation,
      normalMinTempC: d.normalMinTempC,
      ...baseline,
    };
  });

  const depotAnchor =
    state.districts.find((d) => d.districtId === state.depotDistrictId) ?? state.districts[0];

  const depot: ShelterEntity = {
    shelterId: `dp-${state.stateId}`,
    districtId: depotAnchor.districtId,
    name: state.depotName,
    kind: 'depot',
    coordinates: { lat: depotAnchor.lat, lng: depotAnchor.lng },
    capacity: 0,
    currentOccupancy: 0,
    blanketsAvailable: 2400,
    foodPacketsAvailable: 3500,
    activeVolunteers: 60,
  };

  const shelters: ShelterEntity[] = [
    depot,
    ...state.districts.map((d, idx) => {
      const cap = d.vulnerablePopulation >= 80000 ? 220 : d.vulnerablePopulation >= 40000 ? 150 : 90;
      const occ = Math.round(cap * (0.68 + ((idx % 3) * 0.08)));
      return {
        shelterId: `sh-${d.districtId}`,
        districtId: d.districtId,
        name: `${d.name.split(' (')[0]} Winter Night Shelter`,
        kind: 'shelter' as const,
        coordinates: {
          lat: Number((d.lat + 0.012).toFixed(4)),
          lng: Number((d.lng - 0.012).toFixed(4)),
        },
        capacity: cap,
        currentOccupancy: occ,
        blanketsAvailable: Math.round(cap * 0.45),
        foodPacketsAvailable: Math.round(cap * 0.7),
        activeVolunteers: 6 + (idx % 4),
      };
    }),
  ];

  return { districts, shelters };
}
