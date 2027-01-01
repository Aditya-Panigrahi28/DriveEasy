import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { Car } from '../../models/car.model';

@Component({
  selector: 'app-cars',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule],
  templateUrl: './cars.html',
  styleUrl: './cars.css'
})
export class CarsComponent {
  cars: Car[] = [];
  searchText = '';
  readonly carTypes = ['Hatchback', 'Sedan', 'SUV', 'MUV'];
  readonly fuelTypes = ['Petrol', 'Diesel', 'CNG'];
  readonly transmissionTypes = ['Manual', 'Automatic'];

  selectedTypes: string[] = [];
  selectedFuels: string[] = [];
  selectedTransmissions: string[] = [];
  activeTypes: string[] = [];
  activeFuels: string[] = [];
  activeTransmissions: string[] = [];

  constructor(private data: DataService, private router: Router) {
    this.cars = this.data.getCars();
  }

  filteredCars(): Car[] {
    const text = this.searchText.trim().toLowerCase();
    return this.cars.filter(car => {
      const matchesText = !text || `${car.name} ${car.type} ${car.fuel} ${car.transmission}`.toLowerCase().includes(text);
      const matchesType = this.activeTypes.length === 0 || this.activeTypes.includes(car.type);
      const matchesFuel = this.activeFuels.length === 0 || this.activeFuels.includes(car.fuel);
      const matchesTransmission = this.activeTransmissions.length === 0 || this.activeTransmissions.includes(car.transmission);
      return matchesText && matchesType && matchesFuel && matchesTransmission;
    });
  }

  availableCount(): number {
    return this.cars.filter(car => car.available).length;
  }

  activeFilterCount(): number {
    return this.activeTypes.length + this.activeFuels.length + this.activeTransmissions.length;
  }

  toggleType(value: string, event: Event): void {
    this.selectedTypes = this.toggleValue(this.selectedTypes, value, (event.target as HTMLInputElement).checked);
  }

  toggleFuel(value: string, event: Event): void {
    this.selectedFuels = this.toggleValue(this.selectedFuels, value, (event.target as HTMLInputElement).checked);
  }

  toggleTransmission(value: string, event: Event): void {
    this.selectedTransmissions = this.toggleValue(this.selectedTransmissions, value, (event.target as HTMLInputElement).checked);
  }

  applyFilters(): void {
    this.activeTypes = [...this.selectedTypes];
    this.activeFuels = [...this.selectedFuels];
    this.activeTransmissions = [...this.selectedTransmissions];
  }

  clearFilters(): void {
    this.selectedTypes = [];
    this.selectedFuels = [];
    this.selectedTransmissions = [];
    this.activeTypes = [];
    this.activeFuels = [];
    this.activeTransmissions = [];
    this.searchText = '';
  }

  bookCar(car: Car): void {
    if (!car.available) return;
    this.router.navigate(['/rent'], { queryParams: { carId: car.id } });
  }

  onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = '/assets/car-placeholder.svg';
  }

  private toggleValue(current: string[], value: string, checked: boolean): string[] {
    return checked ? [...new Set([...current, value])] : current.filter(item => item !== value);
  }
}
