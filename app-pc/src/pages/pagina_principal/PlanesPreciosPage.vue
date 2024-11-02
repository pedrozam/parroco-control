<template>
  <div class="q-pa-md">
    <h1 class="text-h4">PLANES Y PRECIOS DE SUSCRIPCIÓN</h1>
    <p>Estos son los planes que tenemos para ti:</p>

    <div class="q-gutter-md row justify-center">
      <q-card v-for="plan in plans" :key="plan.title" class="my-card" :class="{ selected: selectedPlan === plan.title }" @click="selectPlan(plan.title)" :style="{ backgroundColor: plan.color }">
        <q-card-section>
          <q-icon :name="plan.icon" size="50px" class="q-mb-md" />
          <div class="text-h6">{{ plan.title }}</div>
          <div class="text-body1">Costo: {{ plan.cost }} Bs</div>
        </q-card-section>
      </q-card>
    </div>

    <h2 class="text-h6 q-mt-md">Formas de Pago Habilitadas:</h2>
    <div class="q-gutter-md row justify-center">
      <q-btn v-for="payment in payments" :key="payment.method" :label="payment.method" :icon="payment.icon" :color="payment.color" class="payment-button" @click="onPaymentClick(payment.method)" />
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';

const plans = ref([
  {
    title: 'Plan Mensual',
    cost: 70,
    icon: 'calendar_today',
    color: '#64B5F6', // Azul claro
  },
  {
    title: 'Plan Trimestral',
    cost: 180,
    icon: 'calendar_view_week',
    color: '#7c4b7e', // Verde claro
  },
  {
    title: 'Plan Anual',
    cost: 550,
    icon: 'calendar_today',
    color: '#81C784', // Amarillo
  },
]);

const payments = ref([
  {
    method: 'En Efectivo',
    icon: 'monetization_on',
    color: 'green',
  },
  {
    method: 'Pago mediante QR',
    icon: 'qr_code',
    color: 'blue',
  },
  {
    method: 'Transferencia Bancaria',
    icon: 'account_balance',
    color: 'orange',
  },
]);

const selectedPlan = ref('');

const selectPlan = (plan) => {
  selectedPlan.value = selectedPlan.value === plan ? '' : plan; // Permitir deselección
};

const onPaymentClick = (method) => {
  console.log(`Método de pago seleccionado: ${method}`);
};
</script>

<style scoped>
.my-card {
  width: 250px;
  transition: transform 0.3s;
  cursor: pointer;
}

.my-card:hover {
  transform: scale(1.05); /* Efecto de zoom al pasar el mouse */
}

.selected {
  border: 2px solid #FFC107; /* Resaltar plan seleccionado */
}

.payment-button {
  margin: 10px;
}
</style>
