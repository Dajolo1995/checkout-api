import 'dotenv/config';
import { createPool } from '../src/infrastructure/persistence/database';

const image = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=70`;

/** Dummy catalog. Prices in COP cents. */
const PRODUCTS = [
  {
    name: 'Audífonos inalámbricos Pulse',
    description:
      'Audífonos over-ear con cancelación de ruido, 30 horas de batería y carga rápida USB-C.',
    imageUrl: image('photo-1505740420928-5e560c06d30e'),
    priceInCents: 18990000,
    stock: 15,
  },
  {
    name: 'Reloj inteligente Orbit',
    description:
      'Smartwatch con pantalla AMOLED, GPS, monitoreo de ritmo cardiaco y resistencia al agua 5 ATM.',
    imageUrl: image('photo-1523275335684-37898b6baf30'),
    priceInCents: 32990000,
    stock: 8,
  },
  {
    name: 'Cámara instantánea Snap',
    description:
      'Cámara de impresión instantánea con flash automático y modo selfie. Incluye 10 películas.',
    imageUrl: image('photo-1526170375885-4d8ecf77b99f'),
    priceInCents: 41990000,
    stock: 5,
  },
];

const seed = async () => {
  const pool = createPool(process.env.DATABASE_URL ?? '', process.env.DATABASE_SSL === 'true');
  try {
    for (const product of PRODUCTS) {
      const { rowCount } = await pool.query(
        `INSERT INTO products (name, description, image_url, price_in_cents, stock)
         SELECT $1::varchar, $2::text, $3::text, $4::int, $5::int
         WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = $1::varchar)`,
        [product.name, product.description, product.imageUrl, product.priceInCents, product.stock],
      );
      console.log(`${rowCount ? 'Inserted' : 'Skipped'} ${product.name}`);
    }
  } finally {
    await pool.end();
  }
};

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
