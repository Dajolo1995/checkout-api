import 'dotenv/config';
import { createApp } from './bootstrap';
import { APP_CONFIG, AppConfig } from './domain/ports/app-config';

const start = async () => {
  const app = await createApp();
  const { port } = app.get<AppConfig>(APP_CONFIG);
  await app.listen(port);
};

void start();
