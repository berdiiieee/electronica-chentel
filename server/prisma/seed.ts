import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const deviceData = [
  {
    name: 'Smartphone',
    synonyms: [
      'celular',
      'teléfono',
      'telefono',
      'móvil',
      'movil',
      'cel',
      'iphone',
      'android',
      'gsm',
      'terminal',
      'smartphone'
    ],
    brands: [
      'Samsung',
      'Apple',
      'Xiaomi',
      'Motorola',
      'Huawei',
      'Oppo',
      'LG',
      'Nokia',
      'Sony',
      'Google',
      'Honor',
      'OnePlus',
      'Realme',
      'ZTE',
      'Alcatel'
    ],
    defects: [
      'Pantalla rota',
      'No enciende',
      'Batería no dura',
      'Pin de carga no funciona',
      'Se mojó',
      'Botones no responden',
      'Micrófono no sirve',
      'Altavoz distorsionado',
      'Cámara no enfoca',
      'No carga',
      'Se apaga sola',
      'Lento',
      'No reconoce SIM',
      'Huella no funciona',
      'Sistema no arranca',
      'No suena el altavoz',
      'Fallas tras actualización',
      'IMEI / no hay red'
    ]
  },
  {
    name: 'PC',
    synonyms: [
      'computadora',
      'computador',
      'compu',
      'desktop',
      'escritorio',
      'torre',
      'cpu',
      'pc de escritorio',
      'mac',
      'mac mini'
    ],
    brands: [
      'Dell',
      'HP',
      'Lenovo',
      'Armada',
      'Genérica',
      'Compaq',
      'Acer',
      'Asus',
      'MSI',
      'Gigabyte',
      'Apple'
    ],
    defects: [
      'No enciende',
      'Se apaga sola',
      'Lenta',
      'Pantalla azul',
      'Disco duro dañado',
      'Fuera de video',
      'Fuente de poder',
      'Ventilador ruidoso',
      'Sobrecalienta',
      'No da video',
      'Se reinicia sola',
      'USB no funciona'
    ]
  },
  {
    name: 'Laptop',
    synonyms: ['portátil', 'portatil', 'notebook', 'laptop', 'lap top', 'computadora portátil'],
    brands: [
      'Dell',
      'HP',
      'Lenovo',
      'Apple',
      'Acer',
      'Asus',
      'Samsung',
      'MSI',
      'Huawei',
      'Toshiba',
      'Razer',
      'Gigabyte'
    ],
    defects: [
      'No enciende',
      'Pantalla rota',
      'Batería no dura',
      'Teclado no funciona',
      'Cargador no sirve',
      'Sobrecalienta',
      'Se apaga sola',
      'Touchpad no sirve',
      'Bisagra rota',
      'Disco duro',
      'RAM',
      'Ventilador ruidoso',
      'Se reinicia',
      'Puertos USB dañados',
      'Se traba',
      'Pantalla con rayas',
      'No carga'
    ]
  },
  {
    name: 'All-in-One (AIO)',
    synonyms: ['aio', 'todo en uno', 'imac', 'mac all in one'],
    brands: ['Dell', 'HP', 'Lenovo', 'Apple', 'Asus', 'Acer', 'MSI'],
    defects: [
      'No enciende',
      'Pantalla rayada',
      'Lento',
      'No da video',
      'Se apaga sola',
      'Disco duro',
      'Ventilador',
      'Fuente de poder'
    ]
  },
  {
    name: 'Tablet',
    synonyms: ['tablet', 'tableta', 'iPad', 'tab'],
    brands: ['Apple', 'Samsung', 'Lenovo', 'Huawei', 'Xiaomi', 'Amazon', 'LG', 'Microsoft'],
    defects: [
      'Pantalla rota',
      'No enciende',
      'Batería',
      'Pin de carga',
      'Se traba',
      'Táctil no responde',
      'Botón power',
      'Cámara'
    ]
  },
  {
    name: 'TV / Television',
    synonyms: [
      'tele',
      'tv',
      'television',
      'pantalla',
      'smart tv',
      'televisor',
      'led',
      'lcd',
      'tv smart'
    ],
    brands: [
      'Samsung',
      'LG',
      'Sony',
      'Hisense',
      'TCL',
      'Panasonic',
      'Philips',
      'Sharp',
      'Toshiba',
      'Vizio',
      'Haier',
      'Insignia',
      'RCA',
      'Sylvania',
      'Element'
    ],
    defects: [
      'No enciende',
      'No da video',
      'Píxeles muertos',
      'No tiene sonido',
      'HDMI no funciona',
      'Control remoto no sirve',
      'Se apaga sola',
      'Mancha en pantalla',
      'Smart TV lento',
      'LED dañado',
      'Main board',
      'Fuente dañada',
      'Pantalla dañada'
    ]
  },
  {
    name: 'Monitor',
    synonyms: ['pantalla de computadora', 'monitor pc', 'display'],
    brands: ['Samsung', 'LG', 'Dell', 'HP', 'Asus', 'Acer', 'BenQ', 'ViewSonic', 'Lenovo', 'MSI'],
    defects: [
      'No enciende',
      'No da video',
      'Píxeles muertos',
      'Líneas en pantalla',
      'Parpadea',
      'Botones no funcionan',
      'Entrada HDMI',
      'Fuente de poder'
    ]
  },
  {
    name: 'Microondas',
    synonyms: ['horno de microondas'],
    brands: [
      'Samsung',
      'LG',
      'Panasonic',
      'Sharp',
      'Daewoo',
      'Whirlpool',
      'Mabe',
      'General Electric',
      'Hamilton Beach',
      'Oster',
      'Taurus'
    ],
    defects: [
      'No calienta',
      'Se apaga',
      'Gira pero no calienta',
      'Fusible',
      'Display no funciona',
      'Botones',
      'Puerta no cierra',
      'Ruido extraño'
    ]
  },
  {
    name: 'Bocina / Altavoz',
    synonyms: ['bocina', 'altavoz', 'parlante', 'speaker', 'bafle', 'corneta', 'bluetooth speaker'],
    brands: [
      'JBL',
      'Sony',
      'Bose',
      'Logitech',
      'Samsung',
      'LG',
      'Harman Kardon',
      'Marshall',
      'Anker'
    ],
    defects: [
      'No enciende',
      'Bluetooth no conecta',
      'Sonido distorsionado',
      'Batería no dura',
      'No carga',
      'Se apaga sola',
      'Volumen bajo',
      'Botones'
    ]
  },
  {
    name: 'Patineta eléctrica',
    synonyms: ['patineta', 'scooter', 'monopatín', 'hoverboard', 'escuriter', 'patín eléctrico'],
    brands: ['Xiaomi', 'Segway', 'Razor', 'Swagtron', 'Gotrax', 'Halot', 'HiBoy'],
    defects: [
      'No enciende',
      'Batería no dura',
      'Llanta ponchada',
      'Motor no responde',
      'Acelerador no funciona',
      'Freno',
      'No carga',
      'Pantalla'
    ]
  },
  {
    name: 'Consola',
    synonyms: [
      'consola',
      'videojuegos',
      'play',
      'xbox',
      'nintendo',
      'playstation',
      'switch',
      'ps4',
      'ps5'
    ],
    brands: ['Sony', 'Microsoft', 'Nintendo'],
    defects: [
      'No enciende',
      'No lee discos',
      'Sobrecalienta',
      'Ventilador ruidoso',
      'No da video',
      'Control no sincroniza',
      'Puerto HDMI',
      'Fuente de poder',
      'Se apaga'
    ]
  },
  {
    name: 'Impresora',
    synonyms: ['printer', 'impresora', 'multifuncional', 'impresora láser', 'impresora tinta'],
    brands: ['HP', 'Epson', 'Canon', 'Brother', 'Samsung', 'Kyocera', 'Lexmark', 'Xerox'],
    defects: [
      'No imprime',
      'Atascada',
      'No reconoce cartucho',
      'Baja calidad',
      'No enciende',
      'Wifi no conecta',
      'Sensor de papel',
      'Cabezal tapado',
      'Tinta no corre',
      'Ojo de gato (no detecta tinta)',
      'Wifi se pierde'
    ]
  },
  {
    name: 'Router / Módem',
    synonyms: ['router', 'módem', 'modem', 'wifi', 'enrutador', 'access point', 'repetidor'],
    brands: [
      'TP-Link',
      'Linksys',
      'Netgear',
      'Huawei',
      'Ubiquiti',
      'D-Link',
      'Asus',
      'Arris',
      'Motorola'
    ],
    defects: [
      'No enciende',
      'No da internet',
      'Wifi no funciona',
      'Se desconecta',
      'Configuración se pierde',
      'Puerto Ethernet',
      'Cable de poder',
      'Sobrecalienta'
    ]
  },
  {
    name: 'Licuadora',
    synonyms: ['blender', 'licuadora', 'extractor'],
    brands: ['Oster', 'Philips', 'KitchenAid', 'Ninja', 'Nutribullet', 'Black+Decker', 'Braun'],
    defects: [
      'No enciende',
      'Motor no gira',
      'Base no funciona',
      'Fugas',
      'Cuchillas no cortan',
      'Velocidades no cambian',
      'Cable partido'
    ]
  },
  {
    name: 'Aspiradora',
    synonyms: ['aspiradora', 'vacuum', 'aspirador', 'robot aspirador', 'roomba'],
    brands: ['Roomba', 'iRobot', 'Samsung', 'Dyson', 'Kirby', 'Hoover', 'Bissell', 'Kärcher'],
    defects: [
      'No enciende',
      'No aspira',
      'Cable',
      'Cepillo no gira',
      'Batería no dura',
      'Filtro tapado',
      'Ruido extraño'
    ]
  },
  {
    name: 'Secadora',
    synonyms: ['secadora', 'secadora de ropa', 'secadora eléctrica'],
    brands: ['Whirlpool', 'LG', 'Samsung', 'Mabe', 'General Electric', 'Maytag', 'Kenmore'],
    defects: [
      'No enciende',
      'No calienta',
      'No gira',
      'Ruido extraño',
      'Tarda mucho',
      'Se apaga',
      'Puerta no cierra',
      'Cable de poder',
      'Display no funciona'
    ]
  },
  {
    name: 'Cargador / Fuente',
    synonyms: [
      'cargador',
      'fuente',
      'fuente de poder',
      'adaptador',
      'cargador de laptop',
      'fuente laptop'
    ],
    brands: ['Dell', 'HP', 'Lenovo', 'Apple', 'Samsung', 'Anker', 'Belkin', 'Ugreen', 'Baseus'],
    defects: [
      'No carga',
      'Cable roto',
      'Conector dañado',
      'Sobrecalienta',
      'Voltaje inestable',
      'Fusible',
      'Dejó de funcionar'
    ]
  },
  {
    name: 'Batería',
    synonyms: [
      'batería',
      'pila',
      'batería laptop',
      'batería celular',
      'batería externa',
      'power bank'
    ],
    brands: ['Samsung', 'Apple', 'Dell', 'HP', 'Lenovo', 'Anker', 'Xiaomi', 'Sony', 'Panasonic'],
    defects: [
      'No retiene carga',
      'Se descarga rápido',
      'No carga',
      'Hinchada',
      'No la reconoce',
      'Sobrecalienta',
      'Vida útil agotada'
    ]
  },
  {
    name: 'Plancha de pelo',
    synonyms: ['plancha', 'alisadora', 'rizadora', 'tenaza', 'pelo'],
    brands: ['Remington', 'Conair', 'Babyliss', 'Revlon', 'GHD', 'Beauty Pro', 'Alemany', 'Hot Tools', 'Ionic'],
    defects: [
      'No enciende',
      'No calienta',
      'Cable partido',
      'Placas no calientan',
      'No regula temperatura',
      'Luces no funcionan',
      'Se apaga sola',
      'Termostato dañado',
      'No cierra bien'
    ]
  },
  {
    name: 'Aire acondicionado',
    synonyms: [
      'aire',
      'ac',
      'a/a',
      'split',
      'minisplit',
      'clima',
      'aire acondicionado',
      'air conditioner',
      'pinguino',
      'pingüino',
      'enfriador evaporativo'
    ],
    brands: [
      'LG',
      'Samsung',
      'Carrier',
      'Midea',
      'Whirlpool',
      'York',
      'Daikin',
      'Trane',
      'Mirage',
      'GREE',
      'Emerson',
      'Honeywell',
      'New Air',
      'Ventus'
    ],
    defects: [
      'No enfría',
      'No enciende',
      'Fuga de gas',
      'No drena agua',
      'Gotea',
      'Ventilador ruidoso',
      'Compresor no arranca',
      'Tarjeta electrónica',
      'Sensor de temperatura',
      'Filtro sucio',
      'Se apaga sola',
      'Control remoto no funciona',
      'Se congela la unidad',
      'No enfría suficiente'
    ]
  },
  {
    name: 'Freidora de aire',
    synonyms: ['freidora de aire', 'air fryer', 'freidora eléctrica', 'freidora'],
    brands: [
      'Philips',
      'Ninja',
      'Cosori',
      'T-Fal',
      'Hamilton Beach',
      'Instant Pot',
      'Oster',
      'Midea',
      'Alemany',
      'Black+Decker'
    ],
    defects: [
      'No enciende',
      'No calienta',
      'Pantalla no funciona',
      'Botones no responden',
      'Ventilador ruidoso',
      'Se apaga sola',
      'Cable dañado',
      'Timbre no suena',
      'Cesta no cierra',
      'Sensor de temperatura'
    ]
  },
  {
    name: 'Calentador / Calefactor',
    synonyms: ['calentador', 'calefactor', 'calentador eléctrico', 'radiador', 'calentador de aceite', 'torre de calor'],
    brands: [
      'Lasko',
      'DeLonghi',
      'Hamilton Beach',
      'Oster',
      'Honeywell',
      'Solex',
      'Calor',
      'Holmes',
      'Midea',
      'Taurus'
    ],
    defects: [
      'No enciende',
      'No calienta',
      'Se apaga sola',
      'Ruido extraño',
      'Cable dañado',
      'Termostato no funciona',
      'Ventilador no gira',
      'Control remoto no funciona',
      'Fuga de aceite',
      'Olores raros'
    ]
  },
  {
    name: 'Proyector',
    synonyms: ['proyector', 'video proyector', 'cañón', 'proyector multimedia'],
    brands: [
      'Epson',
      'BenQ',
      'Optoma',
      'ViewSonic',
      'Acer',
      'Xiaomi',
      'Samsung',
      'LG',
      'Anker',
      'RCA',
      'Vankyo'
    ],
    defects: [
      'No enciende',
      'No da imagen',
      'Imagen borrosa',
      'Lámpara fundida',
      'Colores raros',
      'Se apaga sola',
      'Sobrecalienta',
      'Ventilador ruidoso',
      'HDMI no funciona',
      'Enfoque no funciona'
    ]
  },
  {
    name: 'Abanico / Ventilador',
    synonyms: ['abanico', 'ventilador', 'ventilador de torre', 'ventilador de pedestal', 'ventilador de piso', 'ventilador de mesa', 'cooler'],
    brands: [
      'Lasko',
      'Honeywell',
      'Oster',
      'Solex',
      'Taurus',
      'Midea',
      'Black+Decker',
      'Rincon',
      'Holmes',
      'Hunter'
    ],
    defects: [
      'No enciende',
      'No gira',
      'Ruido extraño',
      'Botones no funcionan',
      'Control remoto no funciona',
      'Motor caliente',
      'Se apaga sola',
      'Velocidades no cambian',
      'Oscilación no funciona',
      'Cable dañado'
    ]
  },
  {
    name: 'Otro...',
    synonyms: [],
    brands: [],
    defects: []
  }
]

const clientData = [
  { name: 'Fernanda Ríos', phone: '0000001001' },
  { name: 'Ricardo Mendoza', phone: '0000001002' },
  { name: 'Diana Paredes', phone: '0000001003' },
  { name: 'Héctor Vázquez', phone: '0000001004' },
  { name: 'Claudia Núñez', phone: '0000001010' },
  { name: 'Alejandro Delgado', phone: '0000001005' },
  { name: 'Mariana Islas', phone: '0000001006' },
  { name: 'Jorge Peña', phone: '0000001007' },
  { name: 'Liliana Soto', phone: '0000001008' },
  { name: 'Daniel Zavala', phone: '0000001009' }
]

const technicianData = ['Vicente', 'Roberto', 'Antonio']

interface NoteSeed {
  ticketNumber: string
  clientIdx: number
  deviceType: string
  brand: string
  model?: string
  serialNumber?: string
  defect: string
  notes?: string
  workDone?: string
  estimatedCost?: number
  finalCost?: number
  status: string
  daysAgo: number
  warrantyDays?: number
  rework: boolean
  originalTicketRef?: string
}

const noteData: NoteSeed[] = [
  {
    ticketNumber: 'ID-1001',
    clientIdx: 0,
    deviceType: 'Smartphone',
    brand: 'Motorola',
    model: 'Edge 50',
    serialNumber: 'MOTO-ED50-001',
    defect: 'Pantalla rota',
    notes: 'Golpe en la esquina superior izquierda. El display quedó inservible.',
    workDone: 'Cambio de display completo. Se probó táctil y funcionamiento general.',
    estimatedCost: 2200,
    finalCost: 2100,
    status: 'delivered',
    daysAgo: 60,
    warrantyDays: 90,
    rework: false
  },
  {
    ticketNumber: 'ID-1002',
    clientIdx: 1,
    deviceType: 'Laptop',
    brand: 'HP',
    model: 'Pavilion 15',
    serialNumber: 'HP-PAV15-002',
    defect: 'No enciende',
    notes: 'Cliente reporta que dejó de funcionar después de una actualización de Windows.',
    estimatedCost: 600,
    status: 'pending',
    daysAgo: 55,
    rework: false
  },
  {
    ticketNumber: 'ID-1003',
    clientIdx: 2,
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    serialNumber: 'APL-IP15P-003',
    defect: 'Batería no dura',
    notes: 'Batería al 78% de capacidad máxima. Se agota en medio día.',
    workDone: 'Reemplazo de batería por una original. Calibración y prueba de carga.',
    estimatedCost: 1200,
    finalCost: 1150,
    status: 'delivered',
    daysAgo: 50,
    warrantyDays: 90,
    rework: false
  },
  {
    ticketNumber: 'ID-1004',
    clientIdx: 3,
    deviceType: 'PC',
    brand: 'Armada',
    model: 'Pro Gamer',
    serialNumber: 'ARM-PG-004',
    defect: 'Se apaga sola',
    notes: 'La PC se apaga aleatoriamente después de 20-30 minutos de uso.',
    workDone: 'Se reemplazó pasta térmica del procesador y se limpió el disipador. Pruebas de estabilidad superadas.',
    estimatedCost: 500,
    finalCost: 450,
    status: 'completed',
    daysAgo: 45,
    rework: false
  },
  {
    ticketNumber: 'ID-1005',
    clientIdx: 4,
    deviceType: 'Tablet',
    brand: 'Samsung',
    model: 'Galaxy Tab A9',
    serialNumber: 'SAMS-TABA9-005',
    defect: 'Táctil no responde',
    notes: 'Cliente invitado. La mitad inferior de la pantalla no responde al tacto.',
    estimatedCost: 1500,
    finalCost: 1400,
    status: 'delivered',
    daysAgo: 35,
    warrantyDays: 30,
    rework: false
  },
  {
    ticketNumber: 'ID-1006',
    clientIdx: 5,
    deviceType: 'TV / Television',
    brand: 'Hisense',
    model: '50A7N',
    serialNumber: 'HIS-50A7-006',
    defect: 'No enciende',
    notes: 'El foco rojo de stand-by prende pero la TV no responde al control ni al botón de encendido.',
    estimatedCost: 900,
    status: 'pending',
    daysAgo: 30,
    rework: false
  },
  {
    ticketNumber: 'ID-1007',
    clientIdx: 6,
    deviceType: 'Impresora',
    brand: 'Epson',
    model: 'L3250',
    serialNumber: 'EPS-L3250-007',
    defect: 'No imprime',
    notes: 'Enciende pero manda error "tinta no reconocida" y no imprime.',
    estimatedCost: 350,
    status: 'cancelled',
    daysAgo: 25,
    rework: false
  },
  {
    ticketNumber: 'ID-1008',
    clientIdx: 7,
    deviceType: 'Bocina / Altavoz',
    brand: 'Sony',
    model: 'SRS-XB43',
    defect: 'Bluetooth no conecta',
    notes: 'El Bluetooth ya no aparece en dispositivos cercanos. Se intentó resetear.',
    estimatedCost: 500,
    status: 'completed',
    daysAgo: 20,
    rework: false
  },
  {
    ticketNumber: 'ID-1009',
    clientIdx: 8,
    deviceType: 'Laptop',
    brand: 'Lenovo',
    model: 'ThinkPad X1 Carbon',
    serialNumber: 'LEN-TPX1-009',
    defect: 'Teclas se atoran',
    notes: 'Varias teclas del lado derecho se atoran al presionarlas. Posible suciedad o desgaste.',
    estimatedCost: 800,
    finalCost: 750,
    status: 'delivered',
    daysAgo: 15,
    warrantyDays: 90,
    rework: false
  },
  {
    ticketNumber: 'ID-1010',
    clientIdx: 9,
    deviceType: 'Consola',
    brand: 'Sony',
    model: 'PlayStation 5',
    serialNumber: 'SONY-PS5-010',
    defect: 'Sobrecalienta',
    notes: 'Se apaga a los 15 minutos de juego. El ventilador suena muy fuerte.',
    estimatedCost: 700,
    status: 'pending',
    daysAgo: 10,
    rework: false
  },
  {
    ticketNumber: 'ID-1011',
    clientIdx: 0,
    deviceType: 'Smartphone',
    brand: 'Motorola',
    model: 'Edge 50',
    serialNumber: 'MOTO-ED50-001',
    defect: 'Carga intermitente',
    notes: 'El pin de carga quedó flojo después de la reparación anterior.',
    workDone: 'Se reemplazó el módulo de carga completo. Se verificó que carga correctamente.',
    estimatedCost: 0,
    finalCost: 0,
    status: 'delivered',
    daysAgo: 5,
    warrantyDays: 30,
    rework: true,
    originalTicketRef: 'ID-1001'
  },
  {
    ticketNumber: 'ID-1012',
    clientIdx: 2,
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    serialNumber: 'APL-IP15P-003',
    defect: 'Batería sigue fallando',
    notes: 'El cliente reporta que la batería nueva también se descarga rápido. Posible problema de placa.',
    estimatedCost: 0,
    status: 'pending',
    daysAgo: 2,
    rework: true,
    originalTicketRef: 'ID-1003'
  }
]

function daysAgo(days: number): Date {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(10, 0, 0, 0)
  return d
}

async function main() {
  console.log('Cleaning existing data...')
  await prisma.serviceNote.deleteMany()
  await prisma.client.deleteMany()
  await prisma.deviceType.deleteMany()
  await prisma.technician.deleteMany()
  console.log('  ✓ Done')

  console.log('\nSeeding technicians...')
  const technicians = await Promise.all(
    technicianData.map((name) => prisma.technician.create({ data: { name } }))
  )
  for (const t of technicians) console.log(`  ✓ ${t.name}`)

  console.log('\nSeeding device types...')
  for (const data of deviceData) {
    const type = await prisma.deviceType.create({
      data: {
        name: data.name,
        synonyms: {
          create: data.synonyms.map((s) => ({ name: s }))
        },
        brands: {
          create: data.brands.map((b) => ({ name: b }))
        },
        defects: {
          create: data.defects.map((d) => ({ name: d }))
        }
      }
    })
    console.log(
      `  ✓ ${type.name} (${data.synonyms.length} synonyms, ${data.brands.length} brands, ${data.defects.length} defects)`
    )
  }

  console.log('\nSeeding clients...')
  const clients = await Promise.all(clientData.map((c) => prisma.client.create({ data: c })))
  for (const c of clients) {
    console.log(`  ✓ ${c.name} (${c.phone})`)
  }

  console.log('\nSeeding service notes...')
  const noteMap = new Map<string, string>() // ticketNumber -> note.id

  for (const n of noteData) {
    const noteDate = daysAgo(n.daysAgo)

    const note = await prisma.serviceNote.create({
      data: {
        ticketNumber: n.ticketNumber,
        clientId: clients[n.clientIdx].id,
        deviceType: n.deviceType,
        brand: n.brand,
        model: n.model ?? null,
        serialNumber: n.serialNumber ?? null,
        defect: n.defect,
        notes: n.notes ?? null,
        workDone: n.workDone ?? null,
        estimatedCost: n.estimatedCost ?? undefined,
        finalCost: n.finalCost ?? undefined,
        status: n.status,
        rework: n.rework,
        date: noteDate,
        createdAt: noteDate,
        originalNoteId: n.originalTicketRef ? noteMap.get(n.originalTicketRef) : undefined,
        receivedById: technicians[noteData.indexOf(n) % technicians.length].id
      }
    })

    noteMap.set(n.ticketNumber, note.id)

    const warrantyLabel: string[] = []
    if (n.rework) warrantyLabel.push('rework')

    // Create warranty for delivered notes
    if (n.status === 'delivered' && n.warrantyDays) {
      const startDate = noteDate
      const endDate = new Date(startDate)
      endDate.setDate(endDate.getDate() + n.warrantyDays)
      const isActive = endDate > new Date()

      await prisma.warranty.create({
        data: {
          serviceNoteId: note.id,
          startDate,
          endDate,
          isActive
        }
      })
      warrantyLabel.push(`${n.warrantyDays}d ${isActive ? 'activa' : 'expirada'}`)
    }

    console.log(
      `  ✓ ${n.ticketNumber} - ${n.brand} ${n.model ?? ''} (${n.status})${warrantyLabel.length ? ` [${warrantyLabel.join(', ')}]` : ''}`
    )
  }

  console.log('\n✓ Seed complete!')
  console.log(`  ${clients.length} clients`)
  console.log(
    `  ${noteData.length} service notes (${noteData.filter((n) => n.status === 'delivered').length} delivered, ${noteData.filter((n) => n.status === 'pending').length} pending, ${noteData.filter((n) => n.status === 'completed').length} completed, ${noteData.filter((n) => n.status === 'cancelled').length} cancelled)`
  )
  console.log(`  ${noteData.filter((n) => n.rework).length} warranty reworks`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
