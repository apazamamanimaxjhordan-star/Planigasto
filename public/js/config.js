export const TODO = "Todo el historial";
export const MODELO_CLAUDE = "claude-sonnet-4-6";

export const SUPABASE_URL = "https://syauzsviyrawqicrcmwl.supabase.co";
export const SUPABASE_KEY = "sb_publishable_7UXgOPXOyFrAn31MmXvsJQ_E2UOZyiF";

export const CAT_GASTO = [
  "Alimentación", "Transporte", "Vivienda", "Servicios", "Salud",
  "Educación", "Entretenimiento", "Ropa", "Otros",
];
export const CAT_INGRESO = ["Salario", "Freelance", "Negocio", "Regalo", "Otros"];
export const CATEGORIAS = { Gasto: CAT_GASTO, Ingreso: CAT_INGRESO };
export const TODAS_CATEGORIAS = [...new Set([...CAT_GASTO, ...CAT_INGRESO])].sort((a, b) => a.localeCompare(b, "es"));

export const NECESIDADES = new Set(["Alimentación", "Transporte", "Vivienda", "Servicios", "Salud", "Educación"]);
export const DESEOS = new Set(["Entretenimiento", "Ropa", "Otros"]);

export const MEDIOS = ["Efectivo", "Yape", "Plin", "Tarjeta de débito", "Tarjeta de crédito", "Transferencia"];
export const MEDIO_DEFECTO = MEDIOS[0];

export const PALABRAS_MEDIO = {
  Yape: ["yape", "yapee", "yapeo", "yapie"],
  Plin: ["plin"],
  "Tarjeta de crédito": ["credito", "visa credito", "tarjeta de credito"],
  "Tarjeta de débito": ["tarjeta", "debito", "visa", "mastercard"],
  Transferencia: ["transferencia", "transferi", "deposito"],
  Efectivo: ["efectivo", "cash", "sencillo"],
};

export const ICONOS_META = [
  "flag", "health_and_safety", "flight", "home", "directions_car", "school",
  "laptop_mac", "diamond", "redeem", "beach_access", "smartphone", "savings",
];

export const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
export const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export const COLOR_INGRESO = "#00896C";
export const COLOR_GASTO = "#D64550";
export const COLOR_AHORRO = "#0E6C74";
export const COLOR_HUESO = "#182448";
export const COLOR_AMBAR = "#D7A25A";
export const COLOR_ANIL = "#182448";

export const PAISES = {
  PE: {
    nombre: "Perú",
    moneda: "S/",
    tiendas: [
      ["Plaza Vea", "https://www.plazavea.com.pe"],
      ["Wong", "https://www.wong.pe"],
      ["Metro", "https://www.metro.pe"],
      ["Makro", "https://www.makro.plazavea.com.pe"],
      ["Shopstar", "https://www.shopstar.pe"],
      ["Flora y Fauna", "https://www.florayfauna.pe"],
      ["Oechsle", "https://www.oechsle.pe"],
      ["Promart", "https://www.promart.pe"],
      ["Farmacia Universal", "https://www.farmaciauniversal.com"],
    ],
  },
  CO: {
    nombre: "Colombia",
    moneda: "$",
    tiendas: [
      ["Olímpica", "https://www.olimpica.com"],
      ["Carulla", "https://www.carulla.com"],
    ],
  },
  AR: {
    nombre: "Argentina",
    moneda: "$",
    tiendas: [
      ["Carrefour", "https://www.carrefour.com.ar"],
      ["Disco", "https://www.disco.com.ar"],
      ["Vea", "https://www.vea.com.ar"],
      ["Jumbo", "https://www.jumbo.com.ar"],
    ],
  },
  MX: {
    nombre: "México",
    moneda: "$",
    tiendas: [["Chedraui", "https://www.chedraui.com.mx"]],
  },
  CL: { nombre: "Chile", moneda: "$", tiendas: [] },
  EC: { nombre: "Ecuador", moneda: "$", tiendas: [] },
  BO: { nombre: "Bolivia", moneda: "Bs", tiendas: [] },
  US: { nombre: "Estados Unidos", moneda: "$", tiendas: [] },
  ES: { nombre: "España", moneda: "€", tiendas: [] },
  OT: { nombre: "Otro país", moneda: "$", tiendas: [] },
};

export const PALABRAS_CATEGORIA = {
  Alimentación: [
    "almuerzo", "comida", "cena", "desayuno", "mercado", "super", "supermercado", "pan",
    "menu", "restaurante", "pollo", "cafe", "snack", "delivery", "rappi", "frutas",
    "verduras", "bodega", "abarrotes", "pizza", "hamburguesa", "lonche", "fruta",
    "arroz", "leche", "huevos", "aceite", "azucar", "carne", "pescado", "fideos", "atun",
    "queso", "yogurt", "panaderia", "market", "minimarket", "compras",
  ],
  Transporte: [
    "pasaje", "taxi", "uber", "bus", "combi", "gasolina", "metro", "cabify", "indrive",
    "indriver", "estacionamiento", "peaje", "colectivo", "tren", "nafta", "combustible", "didi",
  ],
  Vivienda: ["alquiler", "renta", "hipoteca", "mantenimiento", "arriendo", "condominio"],
  Servicios: ["luz", "agua", "internet", "celular", "telefono", "gas", "cable", "recarga", "plan"],
  Salud: [
    "farmacia", "medicina", "medicinas", "doctor", "clinica", "dentista", "seguro", "pastillas",
    "consulta", "analisis", "optica", "lentes",
  ],
  Educación: [
    "curso", "libro", "libros", "colegio", "universidad", "matricula", "pension", "utiles",
    "academia", "clases",
  ],
  Entretenimiento: [
    "cine", "netflix", "spotify", "salida", "juego", "fiesta", "bar", "streaming",
    "concierto", "disney", "hbo", "max", "videojuego", "cerveza", "tragos", "youtube",
  ],
  Ropa: ["ropa", "zapatillas", "polo", "camisa", "pantalon", "zapatos", "vestido", "casaca", "jean"],
};

export const PALABRAS_INGRESO = {
  Salario: ["sueldo", "salario", "quincena", "planilla", "nomina"],
  Freelance: ["freelance", "proyecto", "cliente", "honorarios", "recibo"],
  Negocio: ["venta", "ventas", "negocio", "vendi"],
  Regalo: ["regalo", "propina", "aguinaldo", "bono"],
  Otros: ["ingreso", "cobre", "recibi", "me pagaron", "devolucion", "reembolso"],
};

export const CANASTA_BASICA = [
  ["Arroz 1kg", 0.5], ["Fideos", 0.5], ["Aceite vegetal", 0.25], ["Azúcar 1kg", 0.25],
  ["Leche", 2.0], ["Huevos", 0.5], ["Pollo", 0.75], ["Atún", 1.0], ["Avena", 0.25],
  ["Papa", 0.5], ["Detergente", 0.2], ["Papel higiénico", 0.25],
];

export const SUGERENCIAS_COMPRA = [
  "Arroz 1kg", "Aceite vegetal", "Leche", "Huevos", "Azúcar 1kg", "Fideos",
  "Atún", "Pollo", "Café", "Detergente", "Papel higiénico", "Pan de molde",
];

export const AJUSTES_POR_DEFECTO = {
  pais: "PE",
  ciudad: "",
  moneda: "",
  auto_fijos: "1",
  alertas: "1",
  api_key: "",
  modelo: "",
  nombre: "",
};
