/**
 * Catálogo inicial de aparatos: sinónimos, marcas y fallas frecuentes.
 * Se carga solo la primera vez que se abre la app (ver db/bootstrap.ts).
 */

export interface CatalogEntry {
  name: string
  synonyms: string[]
  brands: string[]
  defects: string[]
}

export const CATALOG: CatalogEntry[] = [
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
    brands: [
      'Remington',
      'Conair',
      'Babyliss',
      'Revlon',
      'GHD',
      'Beauty Pro',
      'Alemany',
      'Hot Tools',
      'Ionic'
    ],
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
    synonyms: [
      'calentador',
      'calefactor',
      'calentador eléctrico',
      'radiador',
      'calentador de aceite',
      'torre de calor'
    ],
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
    synonyms: [
      'abanico',
      'ventilador',
      'ventilador de torre',
      'ventilador de pedestal',
      'ventilador de piso',
      'ventilador de mesa',
      'cooler'
    ],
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
  }
]

/**
 * Lo que más suelen dejar junto con cada aparato (sugerencias de "¿Dejó algo más?").
 * Al usarse el programa, lo que más se escribe para ese aparato sale primero.
 */
export const ACCESSORIES: Record<string, string[]> = {
  Smartphone: ['Funda', 'Chip', 'Memoria', 'Cargador', 'Cable USB'],
  PC: ['Cable de corriente', 'Teclado', 'Mouse', 'Cable de video'],
  Laptop: ['Cargador', 'Funda', 'Mochila', 'Mouse'],
  'All-in-One (AIO)': ['Cable de corriente', 'Cargador', 'Teclado', 'Mouse'],
  Tablet: ['Cargador', 'Funda', 'Cable USB', 'Lápiz'],
  'TV / Television': ['Control', 'Base', 'Patas', 'Cable de corriente', 'Tornillos'],
  Monitor: ['Base', 'Cable de corriente', 'Cable HDMI', 'Eliminador'],
  Microondas: ['Plato', 'Aro giratorio'],
  'Bocina / Altavoz': ['Cargador', 'Cable de corriente', 'Control', 'Micrófono', 'Cable auxiliar'],
  'Patineta eléctrica': ['Cargador'],
  Consola: ['Control', 'Cable HDMI', 'Cable de corriente', 'Base', 'Juego'],
  Impresora: ['Cable de corriente', 'Cable USB', 'Cartuchos'],
  'Router / Módem': ['Eliminador', 'Cable de red', 'Antenas'],
  Licuadora: ['Vaso', 'Tapa'],
  Aspiradora: ['Cargador', 'Manguera', 'Filtro', 'Cepillos'],
  Secadora: ['Boquilla', 'Difusor'],
  'Cargador / Fuente': ['Cable de corriente', 'Cable USB'],
  Batería: ['Cargador'],
  'Plancha de pelo': ['Funda'],
  'Aire acondicionado': ['Control'],
  'Freidora de aire': ['Canasta', 'Charola'],
  'Calentador / Calefactor': ['Control'],
  Proyector: ['Control', 'Cable de corriente', 'Cable HDMI', 'Funda'],
  'Abanico / Ventilador': ['Base', 'Control', 'Aspas', 'Rejilla']
}

/** Para un aparato que no está en el catálogo */
export const GENERAL_ACCESSORIES = ['Cargador', 'Control', 'Cable de corriente', 'Funda', 'Caja']
