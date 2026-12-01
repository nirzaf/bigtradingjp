import { Image } from '@imagekit/react';
import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'img'>, 'src' | 'srcSet' | 'width'> & { src: string; width?: number };

export default function MediaImage({ src, width, ...props }: Props) {
  if (!src.startsWith('https://ik.imagekit.io/')) return <img {...props} src={src} />;
  const url = new URL(src);
  const account = url.pathname.split('/')[1];
  if (!account) return <img {...props} src={src} />;
  return (
    <Image
      {...props}
      src={url.pathname.slice(account.length + 1)}
      urlEndpoint={url.origin + '/' + account}
      width={width}
      transformation={[{ format: 'auto', quality: 80 }]}
      imageBreakpoints={[160, 320, 480, 720, 960, 1280, 1600]}
    />
  );
}
