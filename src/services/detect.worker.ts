import { detect } from './detection';
self.onmessage = ({ data }) => {
  self.postMessage(detect(data.image, data.width, data.height));
};
