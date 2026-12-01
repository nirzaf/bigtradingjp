import { createFileRoute } from '@tanstack/react-router';
import VehiclesPage from '../pages/VehiclesPage';
import { pageHead } from '../utils/siteMetadata';
import { validateVehicleSearch } from '../utils/vehicleSearch';

export const Route = createFileRoute('/vehicles/')({
  validateSearch: validateVehicleSearch,
  head: () => pageHead('/vehicles', 'Vehicles | BIG TRADING'),
  component: VehiclesPage,
});
