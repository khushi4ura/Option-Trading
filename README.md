
# OptionLens: Stock Option Pricing Dashboard

## Executive Summary
This project includes historical SPX options research notebooks (2023 data) and a browser-based options pricing dashboard. The dashboard calculates a theoretical call or put value with the Black–Scholes formula and lets users inspect a simple expiration payoff scenario.

The dashboard is an educational calculator, not a deployed machine-learning model or a trading signal. This repository does not include a trained model artifact or evidence that it can predict prices with 80–90% accuracy. Historical option pricing cannot guarantee future returns.

## Run the dashboard
Open `index.html` in a modern browser. No installation, server, or external data connection is required. Enter current market assumptions manually; the sample values are illustrative and are not live quotes.

## Business Problem
The notebooks explore historical SPX options data and regression models. The dashboard provides a transparent theoretical price estimate, not a forecast of the final market price or advice on when to enter or exit a trade.

## Methodology

### Data Collection and Exploration (EDA)
1. **Data Sourcing:** The data for this project was sourced from "optionsdx.com", specifically focusing on SPX options chain data for the entire year of 2023. The data was structured into four quarterly folders, each containing files for three months.
2. **Initial Data Exploration:**
   - The date range of the data was verified to ensure completeness.
   - Null values were identified and handled through various methods, including merging with external datasets and forward-filling missing data.

### Data Preprocessing
1. **Data Merging:**
   - **Risk-Free Rate Data:** The options data was merged with data from the Federal Reserve Economic Data (FRED), which provided the risk-free rate. Missing values in this data were imputed using a feed-forward technique.
   - **Spot Price Data:** Spot price data was sourced from Yahoo Finance and merged with the options dataset.
2. **Handling Null Values:**
   - After merging, null values were checked and rows containing nulls were dropped to ensure data integrity.
3. **Data Cleaning:**
   - Column names were cleaned by removing square brackets and unnecessary white spaces to ensure consistency in the dataset.

### Feature Engineering
1. **Normalization and Scaling:**
   - The data was normalized and scaled to prepare it for model training. This step ensured that all features contributed equally to the model's learning process.
2. **Additional Feature Creation:**
   - Additional columns were created to enhance the dataset, such as calculating implied volatility, moneyness, and other key financial metrics relevant to options trading.

### Model Development
1. **Model Selection:**
   - The notebook explores several regression models for predicting historical option prices.
2. **Training and Evaluation:**
   - Notebook experiments include training and evaluating regression models. The repository has no serialized model artifact or evidence of reliable out-of-sample trading performance.

## Skills
- Data Collection and Preprocessing
- Exploratory Data Analysis (EDA)
- Feature Engineering
- Machine Learning Model Development
- Predictive Analytics
- Python Programming
- Financial Data Analysis

## Results
The research notebooks explore option pricing and several regression models. The dashboard provides a transparent Black–Scholes estimate and an expiration payoff calculation. Neither should be interpreted as a recommendation to buy, sell, or hold an option.

## Next Steps
- **Model Validation:** Re-evaluate the notebooks with chronological holdout periods, realistic transaction costs, and leakage-resistant features before considering any predictive model.
- **Expand Data Scope:** Incorporate additional data sources and expand the analysis to include other types of options and expiration dates.
- **Live Data:** Add a licensed market-data source before presenting live prices.
- **Backtesting:** Implement a backtesting framework to validate the model's performance in historical trading scenarios.

Options are risky and can result in the loss of the entire premium paid. This project is for education and is not financial advice.
