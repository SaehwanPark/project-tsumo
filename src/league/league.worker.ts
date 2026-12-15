import { playCpuMatch } from '../cpu/headless';
import { fixture, scores } from './league';

self.onmessage = ({ data }: MessageEvent<ReturnType<typeof fixture>[]>) => {
  for (const config of data) self.postMessage(scores(playCpuMatch(config).result));
};
