import MediaImage from '../ui/MediaImage';
import { useState } from 'react';
import { useHydrated } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface ImageGalleryProps {
  images: string[];
  alt: string;
  imageAlt?: string[];
}

const ImageGallery = ({ images, alt, imageAlt }: ImageGalleryProps) => {
  return <Gallery key={images.length} images={images.length ? images : ['/images/logo.png']} alt={alt} imageAlt={imageAlt} />;
};

const Gallery = ({ images, alt, imageAlt }: ImageGalleryProps) => {
  const hydrated = useHydrated();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [fullscreenMode, setFullscreenMode] = useState(false);

  const goToNext = () => {
    setCurrentIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const goToImage = (index: number) => {
    setCurrentIndex(index);
  };

  const toggleFullscreen = () => {
    setFullscreenMode(!fullscreenMode);
  };

  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && fullscreenMode) setFullscreenMode(false);
      }}
    >
      {/* Main Image */}
      <div className="h-64 md:h-96 lg:h-[500px]">
        <div
          className={fullscreenMode
            ? 'fixed inset-0 z-[60] flex items-center justify-center overflow-hidden bg-black'
            : 'relative h-full overflow-hidden rounded-lg'}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={currentIndex}
              className={fullscreenMode ? 'contents' : 'block h-full w-full'}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <MediaImage
                src={images[currentIndex]}
                alt={imageAlt?.[currentIndex] || `${alt} - Image ${currentIndex + 1}`}
                sizes={fullscreenMode ? '100vw' : '(max-width: 1024px) 100vw, 65vw'}
                className={fullscreenMode ? 'object-contain max-h-screen max-w-full' : 'object-cover w-full h-full'}
              />
            </motion.div>
          </AnimatePresence>

          {/* Navigation Arrows */}
          <button
            disabled={!hydrated || images.length < 2}
            className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 text-white p-1 rounded-full hover:bg-black/70 transition-colors"
            onClick={goToPrevious}
            aria-label="Previous image"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            disabled={!hydrated || images.length < 2}
            className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 text-white p-1 rounded-full hover:bg-black/70 transition-colors"
            onClick={goToNext}
            aria-label="Next image"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Fullscreen Toggle */}
          <button
            disabled={!hydrated}
            className="absolute top-2 right-2 bg-black/50 text-white p-1 rounded-full hover:bg-black/70 transition-colors"
            onClick={toggleFullscreen}
            aria-label={fullscreenMode ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {fullscreenMode ? (
              <X className="w-5 h-5" />
            ) : (
              <Maximize2 className="w-5 h-5" />
            )}
          </button>

          {/* Image Counter */}
          <div className="absolute bottom-2 left-2 bg-black/50 text-white px-2 py-1 rounded-md text-sm">
            {currentIndex + 1} / {images.length}
          </div>
        </div>
      </div>

      {/* Thumbnails */}
      {!fullscreenMode && (
        <div className="mt-4 grid grid-cols-5 gap-2">
          {images.map((image, index) => (
            <button
              key={index}
              disabled={!hydrated}
              onClick={() => goToImage(index)}
              className={`relative rounded-md overflow-hidden h-16 md:h-20 transition-all ${
                currentIndex === index 
                  ? 'ring-2 ring-accent-400 ring-offset-2' 
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <MediaImage width={160} sizes="160px" loading="lazy"
                src={image}
                alt={`${alt} thumbnail ${index + 1}`}
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ImageGallery;
