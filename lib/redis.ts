import { Redis } from "@upstash/redis";

// A single Redis client is cached in module state. Each Redis operation is one
// stateless HTTP request, so there is nothing to connect or tear down.
let client: Redis | null = null;

export function getRedis(): Redis {
  if (!client) {
    client = Redis.fromEnv();
  }
  return client;
}
