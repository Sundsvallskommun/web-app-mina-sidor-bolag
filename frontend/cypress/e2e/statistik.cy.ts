import { setIntercepts } from '../support/e2e';
import { RepresentingMode } from '@interfaces/app';
import { getStatisticsData } from '../fixtures/getMeasurementData';
import dayjs from 'dayjs';
import { getMe } from '../fixtures/getMe';
import { Aggregation, Category } from '@interfaces/measurement-data';
import { getNetOwner } from '../fixtures/getNetOwner';
import path from 'path';
import { createEvent, getEvents } from '../fixtures/getExportEvents';
import { getMyPagedAgreements } from 'cypress/fixtures/getMyPagedAgreements';
describe('Statistik', () => {
  beforeEach(() => {
    setIntercepts(RepresentingMode.PRIVATE);
    cy.intercept('GET', '**/api/paged/all-agreements', getMyPagedAgreements());
  });

  const statisticsDataIntercept = () => {
    const yesterday = dayjs().subtract(1, 'day').format('YYYY-MM-DD');
    cy.intercept(
      'GET',
      `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=*&toDate=*&aggregateOn=*`,
      getStatisticsData(yesterday, yesterday, Category.ELECTRICITY, Aggregation.HOUR)
    );
    cy.intercept('POST', '**/api/netowner', getNetOwner());

    cy.visit('/privat/statistik');
    cy.get('#content').should('exist');
    cy.get('h1').should('exist').should('contain.text', 'Din statistik');
  };

  const facilityTypeSelect = () => cy.get('[data-cy="statistics-filter"] select[data-cy^="facility-type-"]');
  const modeSelect = () => cy.get('[data-cy="statistics-filter"] select[data-cy="date-toggle"]');

  const emptyStatisticsDataIntercept = () => {
    cy.intercept('GET', `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=*&toDate=*&aggregateOn=*`, {
      fixture: null,
    });

    cy.intercept('POST', '**/api/netowner', getNetOwner());

    cy.visit('/privat/statistik');
    cy.get('#content').should('exist');
    cy.get('h1').should('exist').should('contain.text', 'Din statistik');
  };

  it('should render components correctly', () => {
    statisticsDataIntercept();
    cy.get('[data-cy="statistics-filter"]').should('exist');
    cy.get('[data-cy="consumption-chart"]').should('exist');
    cy.get('[data-cy="facility-select"]').should('exist');
    cy.get('[data-cy="show-temperature-checkbox"]').should('exist');
    cy.get('[data-cy="export-statistics-button"]').should('exist');
    cy.get('[data-cy="export-statistics-button"]').should('not.be.disabled');
    cy.get('[data-cy="statistics-faq"]').should('exist');
  });

  it('should render filters correctly', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="facility-select"]').should('exist');
    modeSelect().find('option[value="year"]').should('exist');
    modeSelect().find('option[value="month"]').should('exist');
    modeSelect().find('option[value="day"]').should('exist');
    cy.get('[data-cy="compare-year-select"]').should('exist');
  });

  it('should render consumption information correctly', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="address"]').should('exist').should('have.text', getMe.data.addresses[0].address);
    cy.get('[data-cy="total-consumption-value"]').should('exist');
    cy.get('[data-cy="highest-consumption-value"]').should('exist');
    cy.get('[data-cy="average-consumption-value"]').should('exist');
  });

  it('shows the streets of the selected facilities, deduplicated', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="address"]').should('have.text', 'Storgatan 1');

    cy.get('[data-cy="facility-select"] input.sk-form-combobox-select').click();
    cy.contains('[data-cy="facility-select"] .sk-form-combobox-list-option', '444').click();
    cy.get('[data-cy="facility-select"] input[role="option"][value="444"]').should('be.checked');

    cy.get('[data-cy="address"]').should('have.text', 'Storgatan 1, Gamla Vägen 42');
  });

  it('can change category', () => {
    statisticsDataIntercept();

    const fromDate = dayjs().startOf('month').toISOString();
    const toDate = dayjs().toISOString();

    cy.intercept(
      'GET',
      `**/api/measurementdata?category=DISTRICT_HEATING&facilityIds=*&fromDate=*&toDate=*&aggregateOn=*`,
      getStatisticsData(fromDate, toDate, Category.DISTRICT_HEATING, Aggregation.HOUR)
    ).as('getDistrictHeatingData');

    facilityTypeSelect().should('have.value', 'Elförbrukning').select('Fjärrvärme');
    facilityTypeSelect().should('have.value', 'Fjärrvärme');
    cy.wait('@getDistrictHeatingData');

    cy.get('[data-cy="facility-select"]').should('exist');
  });

  it('can display statistics by year, month and day', () => {
    statisticsDataIntercept();

    const fromDate = dayjs().startOf('month').toISOString();
    const toDate = dayjs().toISOString();

    cy.intercept(
      'GET',
      `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=*&toDate=*&aggregateOn=HOUR`,
      getStatisticsData(fromDate, toDate, Category.ELECTRICITY, Aggregation.HOUR)
    ).as('getStatisticsData');

    cy.intercept(
      'GET',
      `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=*&toDate=*&aggregateOn=MONTH`,
      getStatisticsData(fromDate, toDate, Category.ELECTRICITY, Aggregation.MONTH)
    ).as('getStatisticsData');

    modeSelect().select('year');
    modeSelect().should('have.value', 'year');
    modeSelect().select('day');
    modeSelect().should('have.value', 'day');
  });

  it('requests Monday to Sunday per day when displaying statistics by week', () => {
    statisticsDataIntercept();

    // The week before this one, so that it is always within the limits
    const today = dayjs();
    const monday = today.subtract((today.day() + 6) % 7, 'day').subtract(1, 'week');
    const fromDate = monday.format('YYYY-MM-DD');
    const toDate = monday.add(6, 'day').format('YYYY-MM-DD');

    cy.intercept(
      'GET',
      `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=${fromDate}*&toDate=${toDate}*&aggregateOn=DAY`,
      getStatisticsData(fromDate, toDate, Category.ELECTRICITY, Aggregation.DAY)
    ).as('getWeekStatisticsData');

    modeSelect().select('week');
    modeSelect().should('have.value', 'week');
    cy.get('[data-cy="week-select"]').click();
    cy.get('[data-cy="week-select-calendar"]').should('be.visible');
    // The calendar opens on the current month. Last week is listed there, or in the month before.
    cy.get('[data-cy="week-select-calendar"]').then(($calendar) => {
      if (!$calendar.find(`[data-week="${fromDate}"]`).length) {
        cy.get('[data-cy="week-calendar-previous"]').click();
      }
    });
    cy.get(`[data-cy="week-calendar-week"][data-week="${fromDate}"]`).click();
    cy.get('[data-cy="week-select-calendar"]').should('not.exist');

    cy.wait('@getWeekStatisticsData');
    // The week is shown instead of the picked date
    cy.get('[data-cy="week-select-value"]')
      .should('contain.text', 'Vecka')
      .and('contain.text', monday.add(3, 'day').format('YYYY'));
    cy.get('[data-cy="consumption-chart"]').should('exist');
  });

  it('clamps day when switching from a 31-day month to a shorter month', () => {
    statisticsDataIntercept();

    modeSelect().select('day');
    cy.get('[data-cy="day-select"]').clear().type('2024-03-31').blur();
    cy.get('[data-cy="day-select"]').should('have.value', '2024-03-31');

    modeSelect().select('month');
    cy.get('[data-cy="month-select"]').select('2024-04-01');

    modeSelect().select('day');
    cy.get('[data-cy="day-select"]').should('have.value', '2024-04-30');
  });

  it('hides the compare year while only the highest value is shown', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="compare-year-select"]').should('exist');

    cy.get('[data-cy="show-highest-checkbox"]').closest('label').click();
    cy.get('[data-cy="show-highest-checkbox"]').should('be.checked');
    cy.get('[data-cy="compare-year-select"]').should('not.exist');
    cy.get('[data-cy="consumption-chart"]').should('exist');

    cy.get('[data-cy="show-highest-checkbox"]').closest('label').click();
    cy.get('[data-cy="show-highest-checkbox"]').should('not.be.checked');
    cy.get('[data-cy="compare-year-select"]').should('exist');
  });

  it('requests and receives correct dates when comparing statistics', () => {
    statisticsDataIntercept();

    const fromDate = dayjs().startOf('month').subtract(1, 'year').format('YYYY');
    const toDate = dayjs().subtract(1, 'year').format('YYYY');

    const yesterdayLastYear = dayjs().subtract(1, 'day').subtract(1, 'year').format('YYYY-MM-DD');
    cy.intercept(
      'GET',
      `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=${fromDate}*&toDate=${toDate}*&aggregateOn=*`,
      getStatisticsData(yesterdayLastYear, yesterdayLastYear, Category.ELECTRICITY, Aggregation.HOUR)
    ).as('getStatisticsDataToCompare');

    cy.get('[data-cy="compare-year-select"]').should('exist').select(1);
    cy.wait('@getStatisticsDataToCompare').then((interception) => {
      cy.get('[data-cy="compare-year-select"]').should(
        'have.value',
        dayjs(interception.request.query.fromDate).format('YYYY')
      );
      cy.get('[data-cy="compare-year-select"]').should(
        'have.value',
        dayjs(interception.request.query.toDate).format('YYYY')
      );
      cy.get('[data-cy="compare-year-select"]').should(
        'have.value',
        dayjs(interception.response?.body.data.fromDate).format('YYYY')
      );
      cy.get('[data-cy="compare-year-select"]').should(
        'have.value',
        dayjs(interception.response?.body.data.toDate).format('YYYY')
      );
    });
  });

  it('can compare district heating consumption against Normalår', () => {
    statisticsDataIntercept();

    const fromYear = dayjs().startOf('year').format('YYYY-MM-DD');
    const toYear = dayjs().endOf('year').format('YYYY-MM-DD');

    // District heating in year view aggregates on MONTH and includes the corrected_usage series
    cy.intercept(
      'GET',
      `**/api/measurementdata?category=DISTRICT_HEATING&facilityIds=*&fromDate=*&toDate=*&aggregateOn=*`,
      getStatisticsData(fromYear, toYear, Category.DISTRICT_HEATING, Aggregation.MONTH, '333', true)
    ).as('getDistrictHeatingYearData');

    // Normalår is only offered for district heating in the year view
    facilityTypeSelect().select('Fjärrvärme');
    modeSelect().select('year');

    cy.get('[data-cy="compare-year-select"]').should('exist').select('normalYear');
    cy.get('[data-cy="compare-year-select"]').should('have.value', 'normalYear');

    // Both the total and the normalårskorrigerad value are shown, and the chart still renders
    cy.get('[data-cy="total-consumption-value"]').should('exist');
    cy.get('[data-cy="corrected-consumption-value"]').should('exist');
    cy.get('[data-cy="consumption-chart"]').should('exist');
    cy.contains('Normalårskorrigerad förbrukning').should('exist');
  });

  it('does not offer Normalår for electricity', () => {
    statisticsDataIntercept();

    cy.intercept(
      'GET',
      `**/api/measurementdata?category=ELECTRICITY&facilityIds=*&fromDate=*&toDate=*&aggregateOn=MONTH`,
      getStatisticsData(
        dayjs().startOf('year').format('YYYY-MM-DD'),
        dayjs().endOf('year').format('YYYY-MM-DD'),
        Category.ELECTRICITY,
        Aggregation.MONTH
      )
    );

    // Stay on electricity (explicit, so the test does not rely on the default selection)
    facilityTypeSelect().select('Elförbrukning');
    modeSelect().select('year');
    cy.get('[data-cy="compare-year-select"] option[value="normalYear"]').should('not.exist');
  });

  it('can view export events', () => {
    statisticsDataIntercept();
    cy.intercept('GET', '**/api/event/get?**', getEvents());

    cy.get('[data-cy="event-log-toggle"]').should('exist').contains('Visa exporter').click({ force: true });
    cy.get('[data-cy="event-item-2025-01-07"]')
      .should('exist')
      .should('include.text', 'Storgatan 1')
      .should('include.text', '333')
      .should('include.text', 'Fjärrvärme');

    cy.get('[data-cy="page-count"]')
      .should('exist')
      .should('have.text', `Visar ${getEvents().data.size} av ${getEvents().data.totalElements}`);
    cy.get('[data-cy="show-more-events-button"]').should('exist');
    cy.get('[data-cy="event-log-toggle"]').should('exist').contains('Dölj exporter').click({ force: true });
  });

  it('can open and close export modal', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="export-statistics-button"]').should('not.be.disabled').click();
    cy.contains('Exportera statistik till Excel').should('exist');
    cy.get('[data-cy="export-modal-cancel-button"]').click();
    cy.contains('Exportera statistik till Excel').should('not.exist');
  });

  it('export modal has facility pre-selected and export button is enabled', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="export-statistics-button"]').should('not.be.disabled').click();
    cy.get('[data-cy="export-modal-confirm-button"]').should('not.be.disabled');
  });

  it('export modal disables export when all facilities are deselected', () => {
    statisticsDataIntercept();

    cy.intercept(
      'GET',
      `**/api/measurementdata?category=DISTRICT_HEATING&facilityIds=*&fromDate=*&toDate=*&aggregateOn=*`,
      getStatisticsData(
        dayjs().startOf('month').format('YYYY-MM-DD'),
        dayjs().format('YYYY-MM-DD'),
        Category.DISTRICT_HEATING,
        Aggregation.HOUR
      )
    );
    facilityTypeSelect().select('Fjärrvärme');

    cy.get('[data-cy="export-statistics-button"]').should('not.be.disabled').click();
    cy.get('[data-cy="export-facilities-accordion-header"]').click();
    cy.get('[data-cy="export-facilities-select-all"]').click({ force: true });
    cy.get('[data-cy="export-modal-confirm-button"]').should('be.disabled');
  });

  it('export modal shows time interval option for electricity day period', () => {
    statisticsDataIntercept();

    cy.get('[data-cy="export-statistics-button"]').should('not.be.disabled').click();
    cy.get('[data-cy="export-category-select"]').select(Category.ELECTRICITY);
    cy.get('[data-cy="export-modal-date-toggle-day-button"]').click();
    cy.contains('Tidsupplösning').should('exist');
  });

  it('can export statistics and create event', () => {
    statisticsDataIntercept();
    cy.intercept('POST', '**/api/event/create**', createEvent());

    const downloadsFolder = Cypress.config('downloadsFolder');
    const exportFileName = path.join(downloadsFolder, `Export-Elförbrukning-${dayjs().format('YYYY-MM-DD')}.xlsx`);

    cy.get('[data-cy="export-statistics-button"]').should('not.be.disabled').click();
    cy.get('[data-cy="export-modal-confirm-button"]').should('not.be.disabled').click();
    cy.readFile(exportFileName);
  });

  it('can handle empty data response', () => {
    emptyStatisticsDataIntercept();

    cy.get('[data-cy="empty-response-container"]').should('exist');
    cy.get('[data-cy="export-statistics-button"]').should('be.disabled');
  });
});
