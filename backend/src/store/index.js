import { SeededMemoryStore } from "./memoryStore.js";
import { MongoStore } from "./mongoStore.js";

export function createStore(config) {
  if (config.useMemoryStore) {
    return new SeededMemoryStore();
  }
  return new MongoStore();
}
