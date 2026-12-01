import { createFileRoute, notFound } from '@tanstack/react-router';
import { translate } from '../contexts/LanguageContext';
import { getVehicleById } from '../data/vehicles';
import VehicleDetailPage, { VehicleNotFound } from '../pages/VehicleDetailPage';
import { pageHead, siteOrigin } from '../utils/siteMetadata';

export const Route = createFileRoute('/vehicles/$vehicleId')({
  loader: ({ params }) => {
    const vehicle = getVehicleById(params.vehicleId);
    if (!vehicle) throw notFound();
    return vehicle;
  },
  head: ({ loaderData: vehicle, match }) => {
    if (!vehicle) return { meta: [{ title: 'Vehicle Not Found | BIG TRADING' }] };

    const title = `${vehicle.make} ${vehicle.model} (${vehicle.year}) | BIG TRADING`;
    const description = translate(match.context.language, 'vehicle.lancer.description');
    const image = new URL(vehicle.images.main, siteOrigin).href;
    const metadata = pageHead(`/vehicles/${vehicle.id}`, title, description, image);

    return {
      ...metadata,
      meta: [
        ...metadata.meta,
        { name: 'keywords', content: `${vehicle.make}, ${vehicle.model}, used vehicle, export, Japan, ${vehicle.year}, ${vehicle.fuelType}` },
      ],
      scripts: [{
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Vehicle',
          name: `${vehicle.make} ${vehicle.model}`,
          description,
          vehicleIdentificationNumber: vehicle.id,
          modelDate: vehicle.year,
          vehicleEngine: { '@type': 'EngineSpecification', fuelType: vehicle.fuelType },
          mileageFromOdometer: { '@type': 'QuantitativeValue', value: vehicle.mileage, unitCode: 'KMT' },
          brand: { '@type': 'Brand', name: vehicle.make },
          model: vehicle.model,
          offers: {
            '@type': 'Offer',
            availability: vehicle.sold ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
            itemCondition: 'https://schema.org/UsedCondition',
          },
          image,
        }),
      }],
    };
  },
  component: VehicleDetail,
  notFoundComponent: VehicleNotFound,
});

function VehicleDetail() {
  const vehicle = Route.useLoaderData();
  return <VehicleDetailPage vehicle={vehicle} />;
}
