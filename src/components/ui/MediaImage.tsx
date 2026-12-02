import { Image } from '@imagekit/react';
import { useState, type ComponentProps, type ReactEventHandler } from 'react';

type Props = Omit<ComponentProps<'img'>, 'src' | 'srcSet' | 'width'> & { src: string; width?: number };

export default function MediaImage(props: Props) {
  return <ImageSource key={props.src} {...props} />;
}

function ImageSource({ src, width, onError, ...props }: Props) {
  const [failed, setFailed] = useState(false);
  const fallback = '/images/logo.png';
  const handleError: ReactEventHandler<HTMLImageElement> = (event) => {
    setFailed(true);
    onError?.(event);
  };
  if (failed || !src) return <img {...props} width={width} src={fallback} />;
  const url = URL.canParse(src) ? new URL(src) : undefined;
  if (url?.origin !== 'https://ik.imagekit.io') return <img {...props} width={width} onError={handleError} src={src} />;
  const account = url.pathname.split('/')[1];
  if (!account) return <img {...props} width={width} onError={handleError} src={src} />;
  const originalTransformation = url.searchParams.get('tr');
  url.searchParams.delete('tr');
  url.hash = '';
  return (
    <Image
      {...props}
      onError={handleError}
      src={url.href}
      urlEndpoint={url.origin + '/' + account}
      width={width}
      transformation={[...(originalTransformation ? [{ raw: originalTransformation }] : []), { format: 'auto', quality: 80 }]}
      imageBreakpoints={[160, 320, 480, 720, 960, 1280, 1600]}
    />
  );
}
