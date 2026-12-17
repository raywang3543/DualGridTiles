import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createMcpServer } from './index.mjs';

serveStdio(createMcpServer);
