// pages/travel.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Layout from '../../components/Layout';
import dynamic from 'next/dynamic';
import { Carousel } from 'react-responsive-carousel';
import 'react-responsive-carousel/lib/styles/carousel.min.css';
import Image from 'next/image';
import { DESTINATIONS, type Destination } from '../../../data/destinations';

const MapChart = dynamic(() => import('../../components/MapChart'), {
  ssr: false,
});


export default function TravelPage() {
  const currentPath = usePathname() ?? '';

  const destinations = DESTINATIONS;

  const [selectedDestination, setSelectedDestination] = useState<Destination | null>(null);

  const destinationsWithOnClick = destinations.map((dest) => ({
    ...dest,
    onClick: () => setSelectedDestination(dest),
  }));

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, []);

  return (
    <Layout currentPath={currentPath}>
      <div className="travel-page">
        <div className="map-container">
          <MapChart destinations={destinationsWithOnClick} />
        </div>

        {selectedDestination && (
          <div className="modal-overlay" onClick={() => setSelectedDestination(null)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
              <button className="close-button" onClick={() => setSelectedDestination(null)}>
                &times;
              </button>
              <h2>{selectedDestination.name}</h2>
              <p>{selectedDestination.description}</p>
              <Carousel
                showThumbs={false}
                showStatus={false}
                infiniteLoop
                autoPlay
                interval={3000}
              >
                {selectedDestination.images.map((imgSrc, index) => (
                  <div key={index}>
                    <Image
                      src={imgSrc}
                      alt={`${selectedDestination.name} Image ${index + 1}`}
                      width={600}
                      height={400}
                      style={{ objectFit: 'cover' }}
                    />
                  </div>
                ))}
              </Carousel>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        .travel-page {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100vw;
          height: 100vh;
          overflow: hidden;
        }
        .map-container {
          width: 90vw;
          height: 110vh;
        }
        .modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: rgba(0, 0, 0, 0.5);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }
        .modal-content {
          background: #fff;
          padding: 20px;
          border-radius: 8px;
          max-width: 600px;
          width: 80%;
          position: relative;
        }
        .close-button {
          position: absolute;
          top: 10px;
          right: 10px;
          background: transparent;
          border: none;
          font-size: 24px;
          cursor: pointer;
        }
        @media (max-width: 600px) {
          .modal-content {
            width: 95%;
          }
        }
      `}</style>
    </Layout>
  );
}
