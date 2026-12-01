import VehicleGallery from '../components/home/VehicleGallery';
import type { PublicVehicle } from '../server/catalog.server';

export default function VehiclesPage({ vehicles }: { vehicles: PublicVehicle[] }) {
  return <VehicleGallery vehicles={vehicles} serverFiltered />;
}
