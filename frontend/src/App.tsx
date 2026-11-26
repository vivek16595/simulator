import React from 'react';
import { ShopFloorProvider } from './context/ShopFloorContext';
import { FactoryDesigner } from './pages/FactoryDesigner';

export const App: React.FC = () => {
  return (
    <ShopFloorProvider>
      <div className="w-screen h-screen overflow-hidden bg-slate-950 p-0 m-0">
        <FactoryDesigner />
      </div>
    </ShopFloorProvider>
  );
};

export default App;
