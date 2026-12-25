export interface ProvinceCity {
  name: string;
  lat: number;
  lng: number;
  kind?: 'city' | 'town';
}

/**
 * Friendly display names for GeoJSON `adm2_en` entries (especially NCR districts).
 */
const DISPLAY_NAME_OVERRIDES: Record<string, string> = {
  'NCR, City of Manila, First District (Not a Province)': 'Metro Manila (Manila)',
  'NCR, Second District (Not a Province)': 'Metro Manila (QC, Pasig, Marikina...)',
  'NCR, Third District (Not a Province)': 'Metro Manila (CAMANAVA)',
  'NCR, Fourth District (Not a Province)': 'Metro Manila (Makati, BGC, South)',
  'City of Isabela (Not a Province)': 'Isabela City (Basilan)',
  'Special Geographic Area': 'Special Geographic Area (BARMM)',
};

export function getProvinceDisplayName(rawAdm2: string): string {
  return DISPLAY_NAME_OVERRIDES[rawAdm2] ?? rawAdm2;
}

/**
 * Cities and key municipalities for all 88 GeoJSON entries in `phProvinces.json`.
 */
export const PH_PROVINCE_CITIES: Record<string, ProvinceCity[]> = {
  // Region I - Ilocos
  'Ilocos Norte': [
    { name: 'Laoag City', lat: 18.1987, lng: 120.5936, kind: 'city' },
    { name: 'Batac City', lat: 18.0554, lng: 120.5649, kind: 'city' },
    { name: 'Pagudpud', lat: 18.5614, lng: 120.7869, kind: 'town' },
    { name: 'Paoay', lat: 18.0615, lng: 120.5194, kind: 'town' },
    { name: 'Bangui', lat: 18.5382, lng: 120.7675, kind: 'town' },
  ],
  'Ilocos Sur': [
    { name: 'Vigan City', lat: 17.5747, lng: 120.3869, kind: 'city' },
    { name: 'Candon City', lat: 17.1945, lng: 120.4481, kind: 'city' },
    { name: 'Narvacan', lat: 17.4209, lng: 120.4744, kind: 'town' },
    { name: 'Santa Maria', lat: 17.3679, lng: 120.4833, kind: 'town' },
    { name: 'Tagudin', lat: 16.9347, lng: 120.445, kind: 'town' },
  ],
  'La Union': [
    { name: 'San Fernando City', lat: 16.6159, lng: 120.3167, kind: 'city' },
    { name: 'San Juan (Elyu)', lat: 16.6598, lng: 120.3208, kind: 'town' },
    { name: 'Bauang', lat: 16.5269, lng: 120.3338, kind: 'town' },
    { name: 'Agoo', lat: 16.3227, lng: 120.3658, kind: 'town' },
    { name: 'Luna', lat: 16.8548, lng: 120.378, kind: 'town' },
  ],
  Pangasinan: [
    { name: 'Dagupan City', lat: 16.0433, lng: 120.3333, kind: 'city' },
    { name: 'Alaminos City (Hundred Islands)', lat: 16.1558, lng: 119.9806, kind: 'city' },
    { name: 'San Carlos City', lat: 15.9281, lng: 120.3487, kind: 'city' },
    { name: 'Urdaneta City', lat: 15.9761, lng: 120.5711, kind: 'city' },
    { name: 'Bolinao', lat: 16.3868, lng: 119.8938, kind: 'town' },
    { name: 'Lingayen', lat: 16.0214, lng: 120.2314, kind: 'town' },
    { name: 'Manaoag', lat: 16.0439, lng: 120.4856, kind: 'town' },
  ],

  // CAR - Cordillera
  Abra: [
    { name: 'Bangued', lat: 17.5964, lng: 120.6186, kind: 'town' },
    { name: 'Tayum', lat: 17.6143, lng: 120.648, kind: 'town' },
    { name: 'Dolores', lat: 17.6461, lng: 120.7089, kind: 'town' },
  ],
  Apayao: [
    { name: 'Kabugao', lat: 18.0218, lng: 121.1825, kind: 'town' },
    { name: 'Luna', lat: 18.3324, lng: 121.3728, kind: 'town' },
    { name: 'Conner', lat: 17.7959, lng: 121.3264, kind: 'town' },
  ],
  Benguet: [
    { name: 'Baguio City', lat: 16.4023, lng: 120.596, kind: 'city' },
    { name: 'La Trinidad', lat: 16.4552, lng: 120.5877, kind: 'town' },
    { name: 'Atok', lat: 16.583, lng: 120.6997, kind: 'town' },
    { name: 'Itogon', lat: 16.3616, lng: 120.6787, kind: 'town' },
    { name: 'Kabayan (Mt. Pulag)', lat: 16.6187, lng: 120.8364, kind: 'town' },
  ],
  Ifugao: [
    { name: 'Banaue', lat: 16.9242, lng: 121.0558, kind: 'town' },
    { name: 'Lagawe', lat: 16.8012, lng: 121.1132, kind: 'town' },
    { name: 'Kiangan', lat: 16.7779, lng: 121.0908, kind: 'town' },
    { name: 'Hungduan', lat: 16.8355, lng: 120.985, kind: 'town' },
  ],
  Kalinga: [
    { name: 'Tabuk City', lat: 17.4189, lng: 121.4443, kind: 'city' },
    { name: 'Tinglayan (Buscalan)', lat: 17.266, lng: 121.1322, kind: 'town' },
    { name: 'Lubuagan', lat: 17.3563, lng: 121.1707, kind: 'town' },
  ],
  'Mountain Province': [
    { name: 'Sagada', lat: 17.0833, lng: 120.9, kind: 'town' },
    { name: 'Bontoc', lat: 17.0897, lng: 120.9776, kind: 'town' },
    { name: 'Bauko', lat: 16.9799, lng: 120.8698, kind: 'town' },
  ],

  // Region II - Cagayan Valley
  Batanes: [
    { name: 'Basco', lat: 20.4485, lng: 121.9708, kind: 'town' },
    { name: 'Sabtang', lat: 20.3358, lng: 121.872, kind: 'town' },
    { name: 'Itbayat', lat: 20.7859, lng: 121.8414, kind: 'town' },
    { name: 'Ivana', lat: 20.3711, lng: 121.9154, kind: 'town' },
  ],
  Cagayan: [
    { name: 'Tuguegarao City', lat: 17.6132, lng: 121.727, kind: 'city' },
    { name: 'Aparri', lat: 18.3561, lng: 121.6378, kind: 'town' },
    { name: 'Santa Ana (Palaui)', lat: 18.4631, lng: 122.1438, kind: 'town' },
    { name: 'Claveria', lat: 18.6064, lng: 121.0846, kind: 'town' },
  ],
  Isabela: [
    { name: 'Ilagan City', lat: 17.1489, lng: 121.8891, kind: 'city' },
    { name: 'Cauayan City', lat: 16.9277, lng: 121.7702, kind: 'city' },
    { name: 'Santiago City', lat: 16.6908, lng: 121.5487, kind: 'city' },
    { name: 'Palanan', lat: 17.0581, lng: 122.4294, kind: 'town' },
  ],
  'Nueva Vizcaya': [
    { name: 'Bayombong', lat: 16.4811, lng: 121.1497, kind: 'town' },
    { name: 'Solano', lat: 16.5177, lng: 121.1815, kind: 'town' },
    { name: 'Santa Fe (Dalton Pass)', lat: 16.1613, lng: 120.9389, kind: 'town' },
  ],
  Quirino: [
    { name: 'Cabarroguis', lat: 16.4959, lng: 121.5247, kind: 'town' },
    { name: 'Maddela', lat: 16.3484, lng: 121.6967, kind: 'town' },
    { name: 'Nagtipunan', lat: 16.2169, lng: 121.5924, kind: 'town' },
  ],

  // Region III - Central Luzon
  Aurora: [
    { name: 'Baler', lat: 15.7586, lng: 121.5622, kind: 'town' },
    { name: 'Dingalan', lat: 15.3886, lng: 121.3917, kind: 'town' },
    { name: 'Casiguran', lat: 16.2836, lng: 122.1233, kind: 'town' },
    { name: 'Maria Aurora', lat: 15.7966, lng: 121.4718, kind: 'town' },
  ],
  Bataan: [
    { name: 'Balanga City', lat: 14.6761, lng: 120.5364, kind: 'city' },
    { name: 'Bagac (Las Casas)', lat: 14.5973, lng: 120.3912, kind: 'town' },
    { name: 'Mariveles', lat: 14.4357, lng: 120.4852, kind: 'town' },
    { name: 'Morong', lat: 14.6764, lng: 120.2647, kind: 'town' },
  ],
  Bulacan: [
    { name: 'Malolos City', lat: 14.8433, lng: 120.8114, kind: 'city' },
    { name: 'Meycauayan City', lat: 14.7369, lng: 120.9608, kind: 'city' },
    { name: 'San Jose del Monte City', lat: 14.8139, lng: 121.0453, kind: 'city' },
    { name: 'Baliwag City', lat: 14.9547, lng: 120.9006, kind: 'city' },
    { name: 'Doña Remedios Trinidad', lat: 15.0528, lng: 121.0947, kind: 'town' },
  ],
  'Nueva Ecija': [
    { name: 'Cabanatuan City', lat: 15.4865, lng: 120.9665, kind: 'city' },
    { name: 'Palayan City', lat: 15.5415, lng: 121.0848, kind: 'city' },
    { name: 'San Jose City', lat: 15.7913, lng: 120.9888, kind: 'city' },
    { name: 'Gapan City', lat: 15.3075, lng: 120.9464, kind: 'city' },
    { name: 'Science City of Muñoz', lat: 15.7161, lng: 120.9031, kind: 'city' },
    { name: 'Gabaldon', lat: 15.4581, lng: 121.3379, kind: 'town' },
  ],
  Pampanga: [
    { name: 'San Fernando City', lat: 15.0286, lng: 120.6898, kind: 'city' },
    { name: 'Angeles City', lat: 15.145, lng: 120.5887, kind: 'city' },
    { name: 'Mabalacat City (Clark)', lat: 15.2228, lng: 120.5736, kind: 'city' },
    { name: 'Porac', lat: 15.0706, lng: 120.5425, kind: 'town' },
  ],
  Tarlac: [
    { name: 'Tarlac City', lat: 15.4755, lng: 120.5963, kind: 'city' },
    { name: 'Capas (Mt. Pinatubo)', lat: 15.3278, lng: 120.59, kind: 'town' },
    { name: 'Concepcion', lat: 15.3256, lng: 120.6567, kind: 'town' },
    { name: 'Moncada', lat: 15.7347, lng: 120.5722, kind: 'town' },
  ],
  Zambales: [
    { name: 'Olongapo City', lat: 14.8386, lng: 120.2842, kind: 'city' },
    { name: 'Subic', lat: 14.882, lng: 120.2336, kind: 'town' },
    { name: 'San Antonio (Anawangin)', lat: 14.9481, lng: 120.0886, kind: 'town' },
    { name: 'Iba', lat: 15.3275, lng: 119.9781, kind: 'town' },
    { name: 'Liwliwa / San Felipe', lat: 15.0608, lng: 120.0706, kind: 'town' },
  ],

  // NCR - Metro Manila
  'NCR, City of Manila, First District (Not a Province)': [
    { name: 'Manila (Intramuros)', lat: 14.5896, lng: 120.9747, kind: 'city' },
    { name: 'Binondo, Manila', lat: 14.6003, lng: 120.975, kind: 'city' },
    { name: 'Ermita / Rizal Park', lat: 14.5826, lng: 120.9794, kind: 'city' },
  ],
  'NCR, Second District (Not a Province)': [
    { name: 'Quezon City', lat: 14.676, lng: 121.0437, kind: 'city' },
    { name: 'Pasig City', lat: 14.5764, lng: 121.0851, kind: 'city' },
    { name: 'Marikina City', lat: 14.6507, lng: 121.1029, kind: 'city' },
    { name: 'Mandaluyong City', lat: 14.5794, lng: 121.0359, kind: 'city' },
    { name: 'San Juan City', lat: 14.6019, lng: 121.0355, kind: 'city' },
  ],
  'NCR, Third District (Not a Province)': [
    { name: 'Caloocan City', lat: 14.6577, lng: 120.9842, kind: 'city' },
    { name: 'Valenzuela City', lat: 14.7011, lng: 120.983, kind: 'city' },
    { name: 'Malabon City', lat: 14.6681, lng: 120.9658, kind: 'city' },
    { name: 'Navotas City', lat: 14.6667, lng: 120.9417, kind: 'city' },
  ],
  'NCR, Fourth District (Not a Province)': [
    { name: 'Makati City', lat: 14.5547, lng: 121.0244, kind: 'city' },
    { name: 'Taguig City (BGC)', lat: 14.5508, lng: 121.0498, kind: 'city' },
    { name: 'Pasay City (MOA)', lat: 14.5378, lng: 121.0014, kind: 'city' },
    { name: 'Parañaque City', lat: 14.4793, lng: 121.0198, kind: 'city' },
    { name: 'Las Piñas City', lat: 14.4445, lng: 120.9939, kind: 'city' },
    { name: 'Muntinlupa City (Alabang)', lat: 14.4081, lng: 121.0415, kind: 'city' },
    { name: 'Pateros', lat: 14.5446, lng: 121.0666, kind: 'town' },
  ],

  // Region IV-A - CALABARZON
  Batangas: [
    { name: 'Batangas City', lat: 13.7565, lng: 121.0583, kind: 'city' },
    { name: 'Lipa City', lat: 13.9411, lng: 121.1631, kind: 'city' },
    { name: 'Tanauan City', lat: 14.0863, lng: 121.1497, kind: 'city' },
    { name: 'Calaca City', lat: 13.9306, lng: 120.8131, kind: 'city' },
    { name: 'Santo Tomas City', lat: 14.1079, lng: 121.1414, kind: 'city' },
    { name: 'Nasugbu', lat: 14.0719, lng: 120.6317, kind: 'town' },
    { name: 'Mabini (Anilao)', lat: 13.7606, lng: 120.9278, kind: 'town' },
    { name: 'San Juan (Laiya)', lat: 13.8264, lng: 121.3967, kind: 'town' },
  ],
  Cavite: [
    { name: 'Tagaytay City', lat: 14.1153, lng: 120.9621, kind: 'city' },
    { name: 'Bacoor City', lat: 14.4589, lng: 120.9394, kind: 'city' },
    { name: 'Imus City', lat: 14.4297, lng: 120.9367, kind: 'city' },
    { name: 'Dasmariñas City', lat: 14.3294, lng: 120.9367, kind: 'city' },
    { name: 'Cavite City', lat: 14.4791, lng: 120.897, kind: 'city' },
    { name: 'General Trias City', lat: 14.3869, lng: 120.8811, kind: 'city' },
    { name: 'Trece Martires City', lat: 14.2817, lng: 120.8672, kind: 'city' },
    { name: 'Carmona City', lat: 14.3133, lng: 121.0575, kind: 'city' },
  ],
  Laguna: [
    { name: 'Calamba City', lat: 14.2117, lng: 121.1653, kind: 'city' },
    { name: 'Santa Rosa City', lat: 14.3122, lng: 121.1114, kind: 'city' },
    { name: 'Biñan City', lat: 14.3372, lng: 121.0803, kind: 'city' },
    { name: 'San Pablo City', lat: 14.0683, lng: 121.3256, kind: 'city' },
    { name: 'Cabuyao City', lat: 14.2725, lng: 121.1244, kind: 'city' },
    { name: 'San Pedro City', lat: 14.3595, lng: 121.0473, kind: 'city' },
    { name: 'Los Baños', lat: 14.1667, lng: 121.2417, kind: 'town' },
    { name: 'Pagsanjan', lat: 14.2728, lng: 121.4547, kind: 'town' },
  ],
  Quezon: [
    { name: 'Lucena City', lat: 13.9372, lng: 121.6172, kind: 'city' },
    { name: 'Tayabas City', lat: 14.0264, lng: 121.5922, kind: 'city' },
    { name: 'Real', lat: 14.6647, lng: 121.6042, kind: 'town' },
    { name: 'Mauban (Cagbalete)', lat: 14.1908, lng: 121.7306, kind: 'town' },
    { name: 'Pagbilao', lat: 13.9708, lng: 121.6856, kind: 'town' },
  ],
  Rizal: [
    { name: 'Antipolo City', lat: 14.5864, lng: 121.1756, kind: 'city' },
    { name: 'Tanay', lat: 14.5597, lng: 121.3514, kind: 'town' },
    { name: 'Taytay', lat: 14.5692, lng: 121.1325, kind: 'town' },
    { name: 'Cainta', lat: 14.5786, lng: 121.1167, kind: 'town' },
    { name: 'Angono', lat: 14.5256, lng: 121.1536, kind: 'town' },
    { name: 'Binangonan', lat: 14.4647, lng: 121.1928, kind: 'town' },
  ],

  // Region IV-B - MIMAROPA
  Marinduque: [
    { name: 'Boac', lat: 13.4464, lng: 121.8403, kind: 'town' },
    { name: 'Gasan', lat: 13.3267, lng: 121.8481, kind: 'town' },
    { name: 'Santa Cruz', lat: 13.4758, lng: 122.0289, kind: 'town' },
  ],
  'Occidental Mindoro': [
    { name: 'San Jose', lat: 12.3528, lng: 121.0675, kind: 'town' },
    { name: 'Mamburao', lat: 13.2233, lng: 120.5961, kind: 'town' },
    { name: 'Sablayan (Apo Reef)', lat: 12.8342, lng: 120.7694, kind: 'town' },
  ],
  'Oriental Mindoro': [
    { name: 'Calapan City', lat: 13.4117, lng: 121.1803, kind: 'city' },
    { name: 'Puerto Galera', lat: 13.5023, lng: 120.954, kind: 'town' },
    { name: 'Pinamalayan', lat: 13.0358, lng: 121.4889, kind: 'town' },
    { name: 'Roxas', lat: 12.5872, lng: 121.5194, kind: 'town' },
  ],
  Palawan: [
    { name: 'Puerto Princesa City', lat: 9.7392, lng: 118.7353, kind: 'city' },
    { name: 'El Nido', lat: 11.1949, lng: 119.4013, kind: 'town' },
    { name: 'Coron', lat: 11.9986, lng: 120.2043, kind: 'town' },
    { name: 'San Vicente (Port Barton)', lat: 10.5256, lng: 119.2778, kind: 'town' },
    { name: 'Balabac', lat: 7.9869, lng: 117.0608, kind: 'town' },
  ],
  Romblon: [
    { name: 'Romblon', lat: 12.5781, lng: 122.2708, kind: 'town' },
    { name: 'Odiongan', lat: 12.4011, lng: 121.9864, kind: 'town' },
    { name: 'San Jose (Carabao Island)', lat: 12.0678, lng: 121.9333, kind: 'town' },
  ],

  // Region V - Bicol
  Albay: [
    { name: 'Legazpi City', lat: 13.1391, lng: 123.7438, kind: 'city' },
    { name: 'Tabaco City', lat: 13.3586, lng: 123.7336, kind: 'city' },
    { name: 'Ligao City', lat: 13.2414, lng: 123.5386, kind: 'city' },
    { name: 'Daraga', lat: 13.1494, lng: 123.7117, kind: 'town' },
  ],
  'Camarines Norte': [
    { name: 'Daet', lat: 14.1122, lng: 122.9553, kind: 'town' },
    { name: 'Vinzons (Calaguas)', lat: 14.1753, lng: 122.9061, kind: 'town' },
    { name: 'Jose Panganiban', lat: 14.2897, lng: 122.6911, kind: 'town' },
  ],
  'Camarines Sur': [
    { name: 'Naga City', lat: 13.6218, lng: 123.1948, kind: 'city' },
    { name: 'Iriga City', lat: 13.4222, lng: 123.4106, kind: 'city' },
    { name: 'Caramoan', lat: 13.7703, lng: 123.8617, kind: 'town' },
    { name: 'Pili', lat: 13.5536, lng: 123.2747, kind: 'town' },
  ],
  Catanduanes: [
    { name: 'Virac', lat: 13.5844, lng: 124.2375, kind: 'town' },
    { name: 'Baras (Puraran)', lat: 13.6639, lng: 124.3714, kind: 'town' },
    { name: 'Pandan', lat: 14.0469, lng: 124.1683, kind: 'town' },
  ],
  Masbate: [
    { name: 'Masbate City', lat: 12.3711, lng: 123.6247, kind: 'city' },
    { name: 'Aroroy', lat: 12.5094, lng: 123.3972, kind: 'town' },
    { name: 'San Jacinto (Ticao)', lat: 12.5719, lng: 123.7294, kind: 'town' },
  ],
  Sorsogon: [
    { name: 'Sorsogon City', lat: 12.9742, lng: 124.0058, kind: 'city' },
    { name: 'Donsol', lat: 12.9078, lng: 123.5978, kind: 'town' },
    { name: 'Matnog', lat: 12.5853, lng: 124.0867, kind: 'town' },
    { name: 'Bulusan', lat: 12.7539, lng: 124.1364, kind: 'town' },
  ],

  // Region VI - Western Visayas
  Aklan: [
    { name: 'Kalibo', lat: 11.7061, lng: 122.3647, kind: 'town' },
    { name: 'Malay (Boracay)', lat: 11.9674, lng: 121.9248, kind: 'town' },
    { name: 'Buruanga', lat: 11.8464, lng: 121.8861, kind: 'town' },
  ],
  Antique: [
    { name: 'San Jose de Buenavista', lat: 10.745, lng: 121.9411, kind: 'town' },
    { name: 'Tibiao', lat: 11.2922, lng: 122.0358, kind: 'town' },
    { name: 'Culasi (Mararison)', lat: 11.4258, lng: 122.0592, kind: 'town' },
  ],
  Capiz: [
    { name: 'Roxas City', lat: 11.5853, lng: 122.7511, kind: 'city' },
    { name: 'Panay', lat: 11.5553, lng: 122.7942, kind: 'town' },
    { name: 'Mambusao', lat: 11.4292, lng: 122.5961, kind: 'town' },
  ],
  Guimaras: [
    { name: 'Jordan', lat: 10.6544, lng: 122.5978, kind: 'town' },
    { name: 'Nueva Valencia', lat: 10.5214, lng: 122.5364, kind: 'town' },
    { name: 'Buenavista', lat: 10.6953, lng: 122.6331, kind: 'town' },
  ],
  Iloilo: [
    { name: 'Iloilo City', lat: 10.7202, lng: 122.5621, kind: 'city' },
    { name: 'Passi City', lat: 11.1078, lng: 122.6419, kind: 'city' },
    { name: 'Carles (Gigantes)', lat: 11.5681, lng: 123.1333, kind: 'town' },
    { name: 'Miagao', lat: 10.6442, lng: 122.2353, kind: 'town' },
  ],
  'Negros Occidental': [
    { name: 'Bacolod City', lat: 10.6765, lng: 122.9509, kind: 'city' },
    { name: 'Silay City', lat: 10.8003, lng: 122.9764, kind: 'city' },
    { name: 'Talisay City (The Ruins)', lat: 10.7372, lng: 122.9669, kind: 'city' },
    { name: 'Bago City', lat: 10.5389, lng: 122.8383, kind: 'city' },
    { name: 'San Carlos City', lat: 10.4833, lng: 123.4167, kind: 'city' },
    { name: 'Sipalay City', lat: 9.7519, lng: 122.4044, kind: 'city' },
    { name: 'Sagay City', lat: 10.8967, lng: 123.4158, kind: 'city' },
    { name: 'Kabankalan City', lat: 9.9889, lng: 122.8136, kind: 'city' },
  ],

  // Region VII - Central Visayas
  Bohol: [
    { name: 'Tagbilaran City', lat: 9.6475, lng: 123.8533, kind: 'city' },
    { name: 'Panglao', lat: 9.5789, lng: 123.7469, kind: 'town' },
    { name: 'Carmen (Chocolate Hills)', lat: 9.8256, lng: 124.1981, kind: 'town' },
    { name: 'Anda', lat: 9.7442, lng: 124.5758, kind: 'town' },
    { name: 'Loboc', lat: 9.6358, lng: 124.0319, kind: 'town' },
  ],
  Cebu: [
    { name: 'Cebu City', lat: 10.3157, lng: 123.8854, kind: 'city' },
    { name: 'Lapu-Lapu City (Mactan)', lat: 10.3103, lng: 123.9494, kind: 'city' },
    { name: 'Mandaue City', lat: 10.3236, lng: 123.9223, kind: 'city' },
    { name: 'Talisay City', lat: 10.2447, lng: 123.8494, kind: 'city' },
    { name: 'Carcar City', lat: 10.1061, lng: 123.6403, kind: 'city' },
    { name: 'Bogo City', lat: 11.0517, lng: 124.0056, kind: 'city' },
    { name: 'Danao City', lat: 10.5208, lng: 124.0272, kind: 'city' },
    { name: 'Toledo City', lat: 10.3772, lng: 123.6386, kind: 'city' },
    { name: 'Moalboal', lat: 9.9469, lng: 123.3987, kind: 'town' },
    { name: 'Oslob', lat: 9.5214, lng: 123.4314, kind: 'town' },
  ],
  'Negros Oriental': [
    { name: 'Dumaguete City', lat: 9.3068, lng: 123.3054, kind: 'city' },
    { name: 'Bais City', lat: 9.5906, lng: 123.1211, kind: 'city' },
    { name: 'Bayawan City', lat: 9.3667, lng: 122.8, kind: 'city' },
    { name: 'Tanjay City', lat: 9.5153, lng: 123.1592, kind: 'city' },
    { name: 'Dauin (Apo Island)', lat: 9.1903, lng: 123.2683, kind: 'town' },
  ],
  Siquijor: [
    { name: 'Siquijor', lat: 9.2144, lng: 123.515, kind: 'town' },
    { name: 'San Juan', lat: 9.1667, lng: 123.4917, kind: 'town' },
    { name: 'Lazi', lat: 9.1319, lng: 123.6331, kind: 'town' },
  ],

  // Region VIII - Eastern Visayas
  Biliran: [
    { name: 'Naval', lat: 11.5614, lng: 124.3967, kind: 'town' },
    { name: 'Almeria', lat: 11.6186, lng: 124.3822, kind: 'town' },
    { name: 'Maripipi (Sambawan)', lat: 11.7847, lng: 124.3372, kind: 'town' },
  ],
  'Eastern Samar': [
    { name: 'Borongan City', lat: 11.6081, lng: 125.4328, kind: 'city' },
    { name: 'Guiuan', lat: 11.0333, lng: 125.7247, kind: 'town' },
    { name: 'Sulat', lat: 11.8117, lng: 125.4547, kind: 'town' },
  ],
  Leyte: [
    { name: 'Tacloban City', lat: 11.2444, lng: 125.0039, kind: 'city' },
    { name: 'Ormoc City', lat: 11.005, lng: 124.6075, kind: 'city' },
    { name: 'Baybay City', lat: 10.6789, lng: 124.8006, kind: 'city' },
    { name: 'Palompon (Kalanggaman)', lat: 11.0511, lng: 124.3861, kind: 'town' },
  ],
  'Northern Samar': [
    { name: 'Catarman', lat: 12.4989, lng: 124.6378, kind: 'town' },
    { name: 'Biri', lat: 12.6819, lng: 124.3611, kind: 'town' },
    { name: 'Laoang', lat: 12.5678, lng: 125.0128, kind: 'town' },
  ],
  Samar: [
    { name: 'Catbalogan City', lat: 11.7753, lng: 124.8861, kind: 'city' },
    { name: 'Calbayog City', lat: 12.0667, lng: 124.6, kind: 'city' },
    { name: 'Basey', lat: 11.2817, lng: 125.0692, kind: 'town' },
  ],
  'Southern Leyte': [
    { name: 'Maasin City', lat: 10.1336, lng: 124.8447, kind: 'city' },
    { name: 'Sogod', lat: 10.3867, lng: 124.9839, kind: 'town' },
    { name: 'Padre Burgos (Limasawa)', lat: 10.0369, lng: 125.0156, kind: 'town' },
  ],

  // Region IX - Zamboanga Peninsula
  'Zamboanga del Norte': [
    { name: 'Dipolog City', lat: 8.5872, lng: 123.3408, kind: 'city' },
    { name: 'Dapitan City', lat: 8.6539, lng: 123.4239, kind: 'city' },
    { name: 'Sindangan', lat: 8.2347, lng: 122.9994, kind: 'town' },
  ],
  'Zamboanga del Sur': [
    { name: 'Pagadian City', lat: 7.8257, lng: 123.437, kind: 'city' },
    { name: 'Zamboanga City', lat: 6.9214, lng: 122.079, kind: 'city' },
    { name: 'Molave', lat: 8.0867, lng: 123.4889, kind: 'town' },
  ],
  'Zamboanga Sibugay': [
    { name: 'Ipil', lat: 7.7847, lng: 122.5861, kind: 'town' },
    { name: 'Kabasalan', lat: 7.7981, lng: 122.7656, kind: 'town' },
    { name: 'Imelda', lat: 7.6694, lng: 122.9278, kind: 'town' },
  ],
  'City of Isabela (Not a Province)': [
    { name: 'Isabela City', lat: 6.7041, lng: 121.9712, kind: 'city' },
  ],

  // Region X - Northern Mindanao
  Bukidnon: [
    { name: 'Malaybalay City', lat: 8.1575, lng: 125.1278, kind: 'city' },
    { name: 'Valencia City', lat: 7.9064, lng: 125.0942, kind: 'city' },
    { name: 'Manolo Fortich (Dahilayan)', lat: 8.3686, lng: 124.8644, kind: 'town' },
    { name: 'Impasugong', lat: 8.3036, lng: 125.0003, kind: 'town' },
  ],
  Camiguin: [
    { name: 'Mambajao', lat: 9.2503, lng: 124.7222, kind: 'town' },
    { name: 'Catarman', lat: 9.1269, lng: 124.6778, kind: 'town' },
    { name: 'Mahinog', lat: 9.1511, lng: 124.7836, kind: 'town' },
  ],
  'Lanao del Norte': [
    { name: 'Iligan City', lat: 8.228, lng: 124.2452, kind: 'city' },
    { name: 'Tubod', lat: 8.055, lng: 123.7908, kind: 'town' },
    { name: 'Kapatagan', lat: 7.9014, lng: 123.7717, kind: 'town' },
  ],
  'Misamis Occidental': [
    { name: 'Oroquieta City', lat: 8.4858, lng: 123.8047, kind: 'city' },
    { name: 'Ozamiz City', lat: 8.1481, lng: 123.8414, kind: 'city' },
    { name: 'Tangub City', lat: 8.0622, lng: 123.7494, kind: 'city' },
  ],
  'Misamis Oriental': [
    { name: 'Cagayan de Oro City', lat: 8.4542, lng: 124.6319, kind: 'city' },
    { name: 'Gingoog City', lat: 8.8214, lng: 125.1031, kind: 'city' },
    { name: 'El Salvador City', lat: 8.5625, lng: 124.5244, kind: 'city' },
    { name: 'Claveria', lat: 8.6097, lng: 124.8939, kind: 'town' },
  ],

  // Region XI - Davao Region
  'Davao de Oro': [
    { name: 'Nabunturan', lat: 7.6044, lng: 125.9636, kind: 'town' },
    { name: 'Monkayo', lat: 7.8236, lng: 126.0531, kind: 'town' },
    { name: 'Maco', lat: 7.3611, lng: 125.8558, kind: 'town' },
  ],
  'Davao del Norte': [
    { name: 'Tagum City', lat: 7.4479, lng: 125.8078, kind: 'city' },
    { name: 'Panabo City', lat: 7.3081, lng: 125.6842, kind: 'city' },
    { name: 'Island Garden City of Samal', lat: 7.0758, lng: 125.7089, kind: 'city' },
  ],
  'Davao del Sur': [
    { name: 'Davao City', lat: 7.1907, lng: 125.4553, kind: 'city' },
    { name: 'Digos City', lat: 6.7497, lng: 125.3572, kind: 'city' },
    { name: 'Santa Cruz (Mt. Apo)', lat: 6.8353, lng: 125.4142, kind: 'town' },
  ],
  'Davao Occidental': [
    { name: 'Malita', lat: 6.4094, lng: 125.6164, kind: 'town' },
    { name: 'Santa Maria', lat: 6.5517, lng: 125.4686, kind: 'town' },
    { name: 'Jose Abad Santos', lat: 5.9203, lng: 125.6472, kind: 'town' },
  ],
  'Davao Oriental': [
    { name: 'Mati City', lat: 6.955, lng: 126.2167, kind: 'city' },
    { name: 'Governor Generoso', lat: 6.6561, lng: 126.0711, kind: 'town' },
    { name: 'Baganga', lat: 7.5731, lng: 126.56, kind: 'town' },
  ],

  // Region XII - SOCCSKSARGEN
  Cotabato: [
    { name: 'Kidapawan City', lat: 7.0083, lng: 125.0894, kind: 'city' },
    { name: 'Midsayap', lat: 7.1917, lng: 124.5347, kind: 'town' },
    { name: 'Kabacan', lat: 7.1069, lng: 124.8261, kind: 'town' },
  ],
  Sarangani: [
    { name: 'Alabel', lat: 6.1011, lng: 125.2869, kind: 'town' },
    { name: 'Glan', lat: 5.8253, lng: 125.2028, kind: 'town' },
    { name: 'Kiamba', lat: 5.9875, lng: 124.6231, kind: 'town' },
  ],
  'South Cotabato': [
    { name: 'General Santos City', lat: 6.1164, lng: 125.1716, kind: 'city' },
    { name: 'Koronadal City', lat: 6.5031, lng: 124.8469, kind: 'city' },
    { name: 'Lake Sebu', lat: 6.2147, lng: 124.7031, kind: 'town' },
  ],
  'Sultan Kudarat': [
    { name: 'Tacurong City', lat: 6.6928, lng: 124.6764, kind: 'city' },
    { name: 'Isulan', lat: 6.6297, lng: 124.6022, kind: 'town' },
    { name: 'Lebak', lat: 6.6347, lng: 124.0594, kind: 'town' },
  ],

  // Region XIII - Caraga
  'Agusan del Norte': [
    { name: 'Butuan City', lat: 8.9475, lng: 125.5406, kind: 'city' },
    { name: 'Cabadbaran City', lat: 9.1236, lng: 125.535, kind: 'city' },
    { name: 'Nasipit', lat: 8.9831, lng: 125.3414, kind: 'town' },
  ],
  'Agusan del Sur': [
    { name: 'Bayugan City', lat: 8.7131, lng: 125.7475, kind: 'city' },
    { name: 'Prosperidad', lat: 8.5997, lng: 125.9153, kind: 'town' },
    { name: 'San Francisco', lat: 8.5067, lng: 125.9781, kind: 'town' },
  ],
  'Dinagat Islands': [
    { name: 'San Jose', lat: 10.0081, lng: 125.5706, kind: 'town' },
    { name: 'Basilisa', lat: 10.0725, lng: 125.5819, kind: 'town' },
    { name: 'Libjo', lat: 10.205, lng: 125.5247, kind: 'town' },
  ],
  'Surigao del Norte': [
    { name: 'Surigao City', lat: 9.789, lng: 125.495, kind: 'city' },
    { name: 'General Luna (Siargao)', lat: 9.7844, lng: 126.1564, kind: 'town' },
    { name: 'Del Carmen (Siargao)', lat: 9.8692, lng: 125.9711, kind: 'town' },
    { name: 'Dapa (Siargao)', lat: 9.7594, lng: 126.0539, kind: 'town' },
  ],
  'Surigao del Sur': [
    { name: 'Tandag City', lat: 9.0786, lng: 126.1986, kind: 'city' },
    { name: 'Bislig City (Tinuy-an)', lat: 8.2128, lng: 126.3164, kind: 'city' },
    { name: 'Hinatuan (Enchanted River)', lat: 8.3686, lng: 126.3369, kind: 'town' },
  ],

  // BARMM
  Basilan: [
    { name: 'Lamitan City', lat: 6.6522, lng: 122.1381, kind: 'city' },
    { name: 'Maluso', lat: 6.5444, lng: 121.8781, kind: 'town' },
    { name: 'Tipo-Tipo', lat: 6.5356, lng: 122.1369, kind: 'town' },
  ],
  'Lanao del Sur': [
    { name: 'Marawi City', lat: 8.0, lng: 124.2928, kind: 'city' },
    { name: 'Malabang', lat: 7.5906, lng: 124.0631, kind: 'town' },
    { name: 'Wao', lat: 7.6414, lng: 124.7317, kind: 'town' },
  ],
  'Maguindanao del Norte': [
    { name: 'Cotabato City', lat: 7.2169, lng: 124.2464, kind: 'city' },
    { name: 'Datu Odin Sinsuat', lat: 7.1167, lng: 124.2167, kind: 'town' },
    { name: 'Sultan Kudarat', lat: 7.2758, lng: 124.2525, kind: 'town' },
  ],
  'Maguindanao del Sur': [
    { name: 'Buluan', lat: 6.7167, lng: 124.7833, kind: 'town' },
    { name: 'Datu Paglas', lat: 6.7439, lng: 124.8594, kind: 'town' },
    { name: 'Shariff Aguak', lat: 6.8639, lng: 124.4428, kind: 'town' },
  ],
  Sulu: [
    { name: 'Jolo', lat: 6.0522, lng: 121.0022, kind: 'town' },
    { name: 'Patikul', lat: 6.0772, lng: 121.0889, kind: 'town' },
    { name: 'Siasi', lat: 5.5453, lng: 120.8161, kind: 'town' },
  ],
  'Tawi-Tawi': [
    { name: 'Bongao', lat: 5.0292, lng: 119.7731, kind: 'town' },
    { name: 'Panglima Sugala', lat: 5.1489, lng: 119.8981, kind: 'town' },
    { name: 'Sitangkai', lat: 4.6611, lng: 119.3931, kind: 'town' },
  ],
  'Special Geographic Area': [
    { name: 'Pikit Area', lat: 7.0542, lng: 124.6714, kind: 'town' },
    { name: 'Carmen Area', lat: 7.2036, lng: 124.7917, kind: 'town' },
  ],
};
