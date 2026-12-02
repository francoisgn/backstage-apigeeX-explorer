import { requestKey, servedFiles } from './testSupport';

const entry = (file: string, variant?: string) => ({
  path: file,
  request: { path: '/v1/organizations/my-org/apis', query: {} },
  ...(variant ? { variant } : {}),
});
const key = requestKey('/v1/organizations/my-org/apis', {});

describe('servedFiles', () => {
  it('serves the file of the selected variant whatever the order of the manifest', () => {
    const variantFirst = [entry('variant.json', 'v'), entry('main.json')];
    const mainFirst = [entry('main.json'), entry('variant.json', 'v')];
    for (const files of [variantFirst, mainFirst]) {
      expect(servedFiles(files, 'v').get(key)).toBe('variant.json');
    }
  });

  it('serves the main file when no variant, or another one, is selected', () => {
    const files = [entry('variant.json', 'v'), entry('main.json')];
    expect(servedFiles(files, undefined).get(key)).toBe('main.json');
    expect(servedFiles(files, 'other').get(key)).toBe('main.json');
  });
});
