import { createFileRoute, notFound } from '@tanstack/react-router';
import { getProduct } from '../server/catalog';
import VehicleDetailPage, { VehicleNotFound } from '../pages/VehicleDetailPage';
import { pageHead, scriptSafeJson, siteOrigin } from '../utils/siteMetadata';

export const Route = createFileRoute('/vehicles/$vehicleId')({
  loader: async ({ params, context }) => {
    const vehicle = await getProduct({ data: { id: params.vehicleId, language: context.language } });
    if (!vehicle) throw notFound();
    return vehicle;
  },
  head: ({ loaderData: vehicle }) => {
    if (!vehicle) return { meta: [{ title: 'Vehicle Not Found | BIG TRADING' }] };

    const title = vehicle.seoTitle || `${vehicle.title ?? vehicle.make + " " + vehicle.model}${vehicle.year ? " (" + vehicle.year + ")" : ""} | BIG TRADING`;
    const description = vehicle.seoDescription || vehicle.description;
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
        children: scriptSafeJson({
          '@context': 'https://schema.org',
          '@type': 'Vehicle',
          name: `${vehicle.make} ${vehicle.model}`,
          description,
          vehicleIdentificationNumber: vehicle.id,
          modelDate: vehicle.year,
          vehicleEngine: { '@type': 'EngineSpecification', fuelType: vehicle.fuelType },
          ...(vehicle.mileage !== null && { mileageFromOdometer: { '@type': 'QuantitativeValue', value: vehicle.mileage, unitCode: 'KMT' } }),
          brand: { '@type': 'Brand', name: vehicle.make },
          model: vehicle.model,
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
