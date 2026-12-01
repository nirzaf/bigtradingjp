import { lazy, Suspense } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import type LottiePlayer from 'react-lottie-player';

const Lottie = lazy(() => import('react-lottie-player'));

export default function VehicleAnimation(props: ComponentProps<typeof LottiePlayer>) {
  const placeholder = <div className={props.className} style={props.style} />;

  return (
    <ClientOnly fallback={placeholder}>
      <Suspense fallback={placeholder}>
        <Lottie {...props} />
      </Suspense>
    </ClientOnly>
  );
}
