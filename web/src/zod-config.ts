import { z } from 'zod';

// The page's security policy blocks runtime code generation, so zod should not try it.
// This lives in its own file because it has to run before any schema is created.
z.config({ jitless: true });
