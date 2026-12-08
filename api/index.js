import { requestHandler } from '../server.js';

export default async function handler(req, res) {
  return requestHandler(req, res);
}
