import 'dotenv/config';
import { App } from './app';
import { Config } from './config';

const config = Config.fromEnv();
App.create(config).listen(config.port);
