import VehicleGallery from '../components/home/VehicleGallery';
import type { ShowcaseVehicle } from '../components/home/homeMedia';

export default function VehiclesPage({ vehicles }: { vehicles: ShowcaseVehicle[] }) {
  return <VehicleGallery vehicles={vehicles} />;
}
