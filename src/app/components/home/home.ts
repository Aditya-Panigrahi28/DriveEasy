import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataService } from '../../services/data.service';
import { AuthService } from '../../services/auth.service';
import { Car } from '../../models/car.model';

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class HomeComponent {
  popularCars: Car[] = [];
  totalCars = 0;

  constructor(private data: DataService, public auth: AuthService) {
    const allCars = this.data.getAvailableCars();
    const featuredNames = ['Toyota Innova Crysta', 'Hyundai i20', 'Honda City'];
    const featured = featuredNames.map(name => allCars.find(car => car.name === name)).filter((car): car is Car => !!car);
    this.popularCars = [...featured, ...allCars.filter(car => !featured.some(item => item.id === car.id))].slice(0, 3);
    this.totalCars = this.data.getCars().length;
  }

  onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = '/assets/car-placeholder.svg';
  }
}
