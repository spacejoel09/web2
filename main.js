const form = document.querySelector("#converterForm");
const fromSelect = document.querySelector("#fromCurrency");
const toSelect = document.querySelector("#toCurrency");
const amountInput = document.querySelector("#amount");
const convertedValue = document.querySelector("#convertedValue");
const rateValue = document.querySelector("#rateValue");
const themeButton = document.querySelector("#themeButton");
const historyButton = document.querySelector("#historyButton");

const fallbackRates = {
	CNY: 7.12,
	USD: 1,
	EUR: 0.92,
	GBP: 0.79,
	JPY: 156.5,
	KGS: 87.1,
	KZT: 510,
	RUB: 97.2
};

function formatNumber(value) {
	return new Intl.NumberFormat("en-US", {
		maximumFractionDigits: 6
	}).format(value);
}

async function getRate(from, to) {
	try {
		const response = await fetch(`https://api.frankfurter.app/latest?from=${from}&to=${to}`);
		if (!response.ok) throw new Error("Rate request failed");
		const data = await response.json();
		return data.rates[to];
	} catch {
		return fallbackRates[to] / fallbackRates[from];
	}
}

form.addEventListener("submit", async (event) => {
	event.preventDefault();

	const amount = Number(amountInput.value);
	if (!Number.isFinite(amount) || amount <= 0) {
		convertedValue.textContent = "";
		rateValue.textContent = "";
		amountInput.focus();
		return;
	}

	const from = fromSelect.value;
	const to = toSelect.value;
	const rate = await getRate(from, to);
	const converted = amount * rate;

	convertedValue.textContent = `${formatNumber(converted)} ${to}`;
	rateValue.textContent = `1 ${from} = ${formatNumber(rate)} ${to}`;
});

themeButton.addEventListener("click", () => {
	const isDark = document.body.classList.toggle("dark");
	themeButton.textContent = isDark ? "Light mode" : "Dark mode";
	localStorage.setItem("converterTheme", isDark ? "dark" : "light");
});

historyButton.addEventListener("click", () => {
	if (convertedValue.textContent && rateValue.textContent) {
		alert(`${convertedValue.textContent}\n${rateValue.textContent}`);
	} else {
		alert("No conversions yet");
	}
});

if (localStorage.getItem("converterTheme") === "dark") {
	document.body.classList.add("dark");
	themeButton.textContent = "Light mode";
}