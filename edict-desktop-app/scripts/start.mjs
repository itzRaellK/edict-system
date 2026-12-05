import {fileURLToPath} from 'node:url';
import {launchDesktop} from './desktop-launcher.mjs';

await launchDesktop({directory:fileURLToPath(new URL('../',import.meta.url))});
